# Architecture

## Request path

```mermaid
flowchart LR
  B[Browser SPA] -->|HTTPS| W[Cloudflare Worker]
  AC[Cloudflare Access, staging only] -.->|edge login| B
  AC -.-> W
  W -->|access JWT check when required| X[Access guard]
  X -->|static assets| A[dist/]
  X -->|JSON /api/*| H[HTTP layer]
  H --> D[Domain rules]
  H --> DB[(D1)]
  H --> S[Session + OIDC adapter]
  S --> G[Google OIDC]
  H -->|draw outbox + waitUntil| E[FMail Worker per env via RPC binding]
  C[Cron 03:17 UTC] --> R[Retention service]
  R -->|retry pending assignment emails| E
  R -->|SSE-C AES-256| O[(R2 archive)]
  R --> DB
```

One deployable Worker serves the built SPA and the API. Production limits
`run_worker_first` to `/api/*`; static files are served from the asset binding
with single-page-application fallback. Staging runs the Worker first for every
route (`run_worker_first: true`) because Cloudflare Access is enforced at the
edge and the JWT is verified in the Worker before either assets or API
handlers run. Staging is the only environment with Access; production is
public-facing for invitees.

## Layers

| Path              | Responsibility                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `src/`            | Vue views (public home/legal, private app), brand tokens/components, router, API client, session state   |
| `shared/`         | Zod input contracts, DTO types, and BRL minor-unit money helpers shared by both sides                    |
| `worker/app.ts`   | Routing, CSRF/origin checks, session resolution, error mapping                                           |
| `worker/http/`    | Responses (JSON + RFC 9457-style problems), cookies, security headers                                    |
| `worker/auth/`    | Provider-neutral identity/login use case, Google + dev adapters, OAuth state, Access JWT guard, sessions |
| `worker/domain/`  | Pure rules: identity contracts, timezone conversion, draw, tokens, eligibility                           |
| `worker/data/`    | D1 SQL adapters and row mappers                                                                          |
| `worker/api/`     | Use cases: events, budgets, wishlists, invitations, participants, assignments                            |
| `worker/email/`   | FMail RPC binding contract, branded HTML message builders, invitation + assignment delivery outbox       |
| `worker/dev/`     | Development-only email preview handlers; return 404 outside `APP_ENV=development`                        |
| `dev/fmail-stub/` | Local-only FMail RPC stub started by `npm run dev:worker` (`env.development`); never deployed            |
| `worker/archive/` | Snapshot builder and 90+90-day retention job                                                             |

Dependencies point inward: `api` may use `data` and `domain`, `domain` imports
neither HTTP nor D1. The draw algorithm and timezone conversion are pure and
tested without the Workers runtime.

## Data model

`users` (profile + legacy `google_sub`), `auth_identities` (provider +
provider subject → user), `sessions` (hashed opaque token), `oauth_states`
(hashed state + provider + nonce + PKCE verifier + browser-binding hash),
`rate_limit_buckets` (hashed fixed-window counters), `events`, `participants`,
`invitations`, `draws`, `assignments`, `event_budgets` (optional BRL range in
integer centavos), `participant_wishlists` (one plain-text hint per
participant), `assignment_email_deliveries` (per-assignment outbox metadata),
`draw_revisions` (metadata of superseded draws), and
`notification_email_deliveries` (lifecycle notice outbox metadata).

Key constraints:

- `auth_identities` primary key `(provider, provider_subject)`; one user may
  have multiple identities in the future. Provider ids are non-empty text, not a
  database enum. Email/name/photo are mutable profile attributes.
- `users.google_sub` remains unique as a temporary dual-write compatibility
  column for rollback during expand/contract; login lookup uses
  `auth_identities`, never e-mail or the legacy column first.
- `event_budgets` is one-to-one with `events` (`currency = 'BRL'`,
  `max_minor >= min_minor >= 0`); absence means no spending range.
- `participant_wishlists` is one-to-one with `participants`, trimmed non-empty
  text up to 2,000 characters; absence means no hint.
- `participants(event_id, user_id)` unique; role `organizer|participant`,
  status `accepted|removed`; `removal_reason` is `left|removed_by_organizer`
  (null while accepted).
- `invitations.token_hash` unique; raw tokens are never stored.
  `invitations.kind` is `personal|open`; a partial unique index allows one
  active open link per event. `invitations.email_status` is
  `not_requested|sent|failed|disabled`; `disabled` records that email transport
  is not configured and the UI shows the link-only fallback.
  `email_last_attempt_at` and `email_attempts` drive the six-hour resend
  cooldown and fresh idempotency keys.
- `draws.event_id` unique: one current draw per event, with `revision`,
  `strategy` (`initial|redraw|repair`), `updated_at`, and an internal
  `last_transition_id` that binds a supersede batch to its own transition.
- `assignments` unique giver and receiver per event (the current revision only),
  plus `CHECK (giver <> receiver)`.
- `assignment_email_deliveries` is one-to-one with `assignments`, with
  `status IN (pending|sent|failed|unknown)`, unique idempotency key (16–128
  chars), attempt counters, and retry timestamps. It stores no email addresses
  or receiver names; they are joined at delivery time.
- `draw_revisions` records each superseded draw's revision, strategy, creator,
  timestamps, and participant count. It intentionally stores no assignment
  pairs.
- `notification_email_deliveries` stores opaque ids, notice kind, recipient
  user, optional subject participant, status, idempotency key, and retry
  counters; addresses and names are joined at delivery time.
- `events.confirmed_at` is a nullable timestamp overlay: `confirmed` is a
  derived status (precedence cancelled > archived > confirmed > raw `drawn`),
  added by migration `0013_event_confirmation.sql`. Existing drawn events are
  backfilled as confirmed.

All timestamps are ISO-8601 UTC strings. Personal data is intentionally minimal.

## Authentication and sessions

Sign-in is provider-neutral: adapters verify provider credentials and return a
`VerifiedIdentity`; the shared `signIn` use case resolves the user by
`(provider, subject)` in `auth_identities` and issues the session. See
[docs/auth.md](auth.md) and [ADR 0006](adr/0006-provider-neutral-auth.md).

1. `GET /api/auth/google/start` creates random `state`, `nonce` and PKCE
   verifier; only the state hash is stored, bound to provider `google`, with a
   10-minute expiry.
2. Google redirects to `GET /api/auth/google/callback`.
3. The Worker validates the ID token signature against Google JWKS, plus
   `iss`, `aud`, `exp`, `iat`, `nbf`, `azp`, `nonce`, and requires a verified
   email and `sub`. JWKS/discovery are cached in-isolate for one hour. The
   callback consumes the state only when its stored provider matches.
4. The Google adapter returns `{ identity, returnTo }`; the shared sign-in use
   case upserts the user by `auth_identities` and dual-writes
   `users.google_sub` for rollback compatibility.
5. A random 32-byte session token is stored in a `HttpOnly`, `SameSite=Lax`
   cookie. Only its SHA-256 hash is persisted. Expiry defaults to 30 days
   (`SESSION_TTL_DAYS`); staging sets `SESSION_TTL_HOURS=6` to match its
   Cloudflare Access session.
6. Logout deletes the session row and clears the cookie.

Dev login uses provider `dev` with the lowercased e-mail as subject; the legacy
column receives `dev:<email>`, matching pre-migration rows. It is refused when
`APP_ENV=production`, regardless of the flag. Accounts are never merged by
e-mail across providers.

### Public and private routes

| Route                             | Access             | Purpose                                                                            |
| --------------------------------- | ------------------ | ---------------------------------------------------------------------------------- |
| `/`                               | Public             | Branded landing page and “Começar um Amigo Secreto” CTA                            |
| `/privacy`, `/terms`              | Public             | pt-BR privacy policy and terms                                                     |
| `/login`                          | Public             | Google/development authentication                                                  |
| `/dashboard`                      | Private            | Event dashboard                                                                    |
| `/events/new`, `/events/:eventId` | Private            | Event creation and event workspace                                                 |
| `/invite/:token`                  | Private after auth | Invitation confirmation; unauthenticated visits go through login/Google and return |

Login defaults to `/dashboard` when no valid same-site `returnTo` is supplied.
Route guards are a UX control; Worker API authorization (`requireUser`,
`requireEventAccess`, `requireOrganizer`) remains the security boundary. Public
pages contain no event or participant data. On staging every route (including
public SPA pages) still requires Cloudflare Access; production is public-facing
for `/`, `/privacy`, `/terms`, and `/login`.

### Cloudflare Access (staging)

When `ACCESS_REQUIRED=true` (staging only), the Worker verifies the
`Cf-Access-Jwt-Assertion` header before routing, assets, or API handling:

- RS256 only, using the team JWKS at
  `https://<ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs` cached for one hour.
  Unknown key ids trigger one forced refresh with a 60-second cooldown; concurrent
  refreshes coalesce.
- Validates `iss` (`https://<ACCESS_TEAM_DOMAIN>`), `aud` contains
  `ACCESS_AUD`, and `exp`, `iat`, `nbf` with 60 seconds of clock skew.
- Missing/placeholder config, missing header, invalid token, or JWKS failure
  fails closed with `403 access_denied` and logs only a reason code. See
  [ADR 0005](adr/0005-cloudflare-access-staging.md) and
  [deploy/cloudflare-access.md](deploy/cloudflare-access.md).

## Gift rules, wishlists, and reveal

- The organizer may set an optional BRL budget (`minMinor`, `maxMinor` in
  centavos) at creation or with `PATCH /api/events/:eventId/settings`. Budget
  changes are locked once the event leaves `collecting`. Invitation previews
  include the budget so invitees see the rule before accepting, but never
  include participant hints.
- Each accepted participant can set, update, or clear only their own plain-text
  wishlist (up to 2,000 characters). Non-members and removed participants get
  `404`. The viewer always sees their own hint; other participants' hints are
  included only when the event's `showGroupHints` setting is on (organizer
  opt-in, default off). Hints stay editable after the draw until archival and
  are rendered strictly as text (Vue interpolation; no HTML or link previews).
- When the draw exists, the event page presents the assignment inside a sealed
  envelope. The recipient name appears only after the user activates “Abrir meu
  amigo secreto”, with reduced-motion users receiving the final state
  immediately. The assignment response and event detail include the recipient's
  latest wishlist (`receiverWishlist`).
- After the draw, the event page also offers a visual-only “Quem começa a
  presentear?” picker. It chooses randomly among accepted participants with the
  browser crypto RNG and is never sent to the API or stored in D1; reloading
  clears the result.
- Cancellation is a terminal overlay: `events.cancelled_at` is set by the
  organizer, and the effective status (`cancelled`) is derived from it while
  the lifecycle `status` column keeps its value (see ADR 0015). Cancelled events
  stay visible read-only to accepted members, reject every mutation, and follow
  the same archive/purge lifecycle.
- Archive snapshots (`schemaVersion: 4`) include the budget, accepted
  participants' hints, the confirmation timestamp, and the cancellation
  timestamp; the purge job deletes both tables with the event rows.

## Invitation lifecycle

- Organizer creates a link; a random 32-byte token is returned once and only
  its SHA-256 hash is stored. Expiry equals the event invitation deadline and is
  read from the event row when the invitation is inserted, so a concurrent
  reschedule cannot leave a stale expiry.
- Rescheduling (`POST /api/events/:eventId/reschedule`, collecting only) updates
  the event timezone, start, and deadline and syncs every pending invitation
  (unconsumed, unrevoked) to the new deadline in the same batch. Pending links
  that had already expired by time become usable again; consumed and revoked
  rows never change. No email is sent. See
  [ADR 0017](adr/0017-event-reschedule.md).
- While the draw is provisional (raw `drawn`, `confirmed_at` null), only new
  `personal` invitations can be created; they expire at `events.starts_at`,
  can be rotated/resent, and are revoked at confirmation (`event_confirmed`).
  Open links are not available after the draw. Accepting one adds or reactivates
  the participant and makes the draw stale. Before the draw, invitations expire at
  `invitation_deadline`.
- If an email is supplied, the Worker attempts FMail delivery and records
  `sent`, `failed`, or `disabled` when the `EMAIL` binding or `EMAIL_FROM` is
  missing (no send attempted; the organizer gets the link-only message).
  Staging and production log `email_transport_disabled` for missing email
  configuration; development and test environments stay quiet.
- A `personal` link is consumed on first use. An `open` link is reusable by any
  signed-in non-member until the same deadline, never sets `consumed_at`, and
  cannot reactivate removed members. Both link types close when the event
  leaves `collecting` (drawing revokes unused invitations).
- Invitation email resend is organizer-only and gated by six hours from the
  last attempt. Each resend rotates the single-use token and uses a new FMail
  idempotency key, so the previous link stops working. Only `sent` invitations
  can be resent; a `failed` one returns `email_delivery_rejected`.
- Rotation (`POST .../invitations/:id/link`) issues a new token for an active
  invitation without sending email, so the organizer can copy or share a link
  that was never stored in plaintext. The UI warns before rotating an
  invitation whose email was already delivered.
- While an invitation is active (pending and before the deadline), the
  organizer's creation result offers a client-side WhatsApp click-to-chat link
  (`https://wa.me/?text=...`) with a pt-BR message containing the event title,
  deadline in the event timezone, organizer name, and invite URL. It is built
  and opened in the browser only (`rel="noopener noreferrer"`), with no app API
  call, no storage, and no phone number; the action hides when the invitation
  expires, is revoked, or is consumed. A resend refreshes the in-memory link
  when it rotates the token.
- Viewing the link requires an authenticated session. The SPA redirects to
  Google and returns to `/invite/:token` afterwards.
- Preview never consumes the invitation.
- Accept claims the invitation with a conditional update (`consumed_at IS NULL`)
  and then inserts/reactivates the participant. Two users racing the same link:
  exactly one wins; the other receives `invitation_consumed`.
- If an existing member opens the link, it is revoked (`already_member`) and the
  UI shows an alert.
- Organizer revocation sets `revoked_at`; revoked/expired/consumed links are
  rejected with 410/409.
- Cancelling an event revokes its active invitations (`event_cancelled`), and
  the preview/accept paths check the event's cancellation before the invitation
  state: the link explains that the event was cancelled. The scheduled handler
  reconciles any leftover active invitation idempotently.
- A participant removed before the draw can rejoin only through a new valid
  invitation (organizer-controlled).

## Draw invariants

Eligibility is server-authoritative:

- effective event status is `collecting` (cancelled events are excluded);
- the invitation deadline is not required (ADR 0013);
- at least four accepted participants (counts the organizer; ADR 0018).

Execution:

1. Atomically claim the event: `UPDATE ... SET status='drawing' WHERE
status='collecting'`. Concurrent callers lose the claim.
2. Generate a derangement with Sattolo's algorithm over participant ids: one
   single cycle, so every giver receives exactly once and nobody draws
   themselves. Randomness comes from `crypto.getRandomValues` with rejection
   sampling.
3. Commit in one atomic D1 batch: draw row, all assignments, revocation of
   pending pre-draw invitations (`event_drawn`), status `drawn`. No assignment
   email delivery row is created and no email is sent here. Unique constraints
   prevent partial/duplicate state. Failures release the claim; a stale claim can
   be retaken after 60 seconds.

Visibility: each participant can query only their own assignment as soon as a
draw exists (`drawn` or `confirmed`). The organizer map is returned only when
`reveal_to_organizer=1` and the draw exists. The setting can change only while
`collecting`.

Confirmation (`POST /api/events/:eventId/confirm`, organizer-only):
`confirmed_at` is set only when the current assignments form one valid single
cycle over the current accepted participants. The same guarded batch revokes
active invitations (`event_confirmed`) and creates one pending
`assignment_email_deliveries` row per assignment (`assignment-email:<id>:1`);
delivery is attempted via `waitUntil` after commit. Repeating confirmation is
idempotent. A confirmed event is frozen and rejects every mutation except
wishlist edits, assignment-email retry, cancellation, and archive/retention.
See [ADR 0018](adr/0018-event-confirmation.md).

## Participant exit, post-draw removal, and repair

- A non-organizer can leave while `collecting` or while the draw is provisional
  (`drawn`, not yet confirmed); the membership becomes `removed` with
  `removal_reason='left'` and the organizer gets a notice. After confirmation
  exit returns `409 leave_closed`.
- The organizer can remove a batch before the draw (no strategy) or while the
  draw is provisional (`strategy` optional):
  - without `strategy`, only memberships are removed; the draw becomes stale
    (`assignmentsStale: true`) and confirmation is blocked until resolved;
  - with `repair`, the cycle is reconnected past removed participants
    (`repairCycle`); rejected with `409 repair_not_possible` when anyone joined
    after the draw;
  - with `redraw`, Sattolo runs over the survivors; at least four survivors are
    required.
    A batch is all-or-nothing. The minimum of four applies only to drawing and
    redrawing, not to removal or exit. After confirmation every removal returns
    `409 removal_closed`.
- Any join, exit, or removal after the draw leaves the assignments stale until
  the organizer runs `POST /api/events/:eventId/draw/resolve` with `redraw` or
  `repair` (same rules as above). Reads keep returning the last assignment
  while stale; no email is sent before confirmation.
- The rewrite is one guarded D1 batch: bump the draw revision with a fresh
  `last_transition_id`, record the superseded revision, delete old deliveries
  and assignments, remove the participants (when any), and insert the new
  assignments. Every later statement is guarded on that transition id and on
  `confirmed_at IS NULL`, so a stale or concurrent request cannot rewrite the
  current assignments. A stale request returns `409 draw_changed`.
- Superseded assignment pairs are deleted; only `draw_revisions` metadata is
  kept for audit.

## Assignment and lifecycle emails

- The confirmation batch creates an outbox row per assignment with idempotency
  key `assignment-email:<assignment-id>:1`. After commit, the handler schedules
  delivery with `executionCtx.waitUntil`; email failures never undo or block the
  confirmation. The draw and any pre-confirmation resolution create no delivery
  rows. Delivery queries and claims require `confirmed_at IS NOT NULL AND
cancelled_at IS NULL`.
- Cancellation marks pending assignment deliveries `failed` with
  `last_error_code = 'EVENT_CANCELLED'` in the same batch as `cancelled_at`, so
  no assignment email is sent after cancellation.
- Delivery joins the assignment to the giver's email/name and the receiver's
  name, then calls FMail RPC `env.EMAIL.sendEmail(SendEmailRequest)` with
  `contentType: 'text/html'` and sender `EMAIL_FROM` + display name
  `Amigo Secreto`. Messages use the Papel & Surpresa palette, inline styles, and
  table layout; all dynamic values are HTML-escaped by the app. The subject
  omits the receiver name; the body contains only the giver's own recipient,
  event link, and event date. Wishlists and the full assignment map are never
  emailed, and emails contain no external images or tracking pixels.
- FMail results drive state: `SENT` → `sent`; `PENDING` or transport exception
  keep `pending` with the same key and exponential backoff; `FAILED`/`ERROR` →
  `failed` (manual retry uses a new attempt key); `UNKNOWN` → `unknown` (not
  auto-retried; manual retry reuses the same key and payload).
- The daily cron retries due `pending` deliveries. The organizer can trigger
  `POST /api/events/:eventId/assignment-emails/retry` after the draw is
  confirmed; it resets failed/unknown rows according to the key rules and
  returns only status counts. Before confirmation it returns `409
confirmation_not_available`. Delivered rows are never resent.
- Outbox rows are deleted during event purge; delivery metadata is not included
  in archive snapshots.

Lifecycle notices use `notification_email_deliveries` with the same status
machine. Exit notices go to the organizer, removal notices to the removed
participant, and cancellation notices to active non-organizers. Keys are
deterministic per subject, so retries and repeated cancellation never duplicate
a notice. A queued notice never blocks or rolls back the membership change.

## Time model

- The organizer submits `YYYY-MM-DDTHH:mm` plus an IANA timezone.
- The server converts wall time to UTC using `Intl` offsets and rejects
  daylight-saving gaps instead of silently shifting the event. Ambiguous
  fall-back times resolve to the earlier instant.
- The deadline must be in the future and before the event start.
- While the event is collecting, the organizer can replace the timezone, event
  start, and deadline through `POST /api/events/:eventId/reschedule`. The new
  start must be in the future and a changed deadline must be in the future; an
  unchanged past deadline is allowed on a start-only edit. The previous schedule
  is not retained, and no email is sent.
- Every display includes the event timezone and, when different, the viewer's
  current browser timezone.

## Retention

- `starts_at <= now - 90 days` and no archive yet: serialize the event snapshot
  and write it to R2 with SSE-C, then mark the event `archived`. Only after a
  successful write is the event hidden. If the key is missing or invalid,
  nothing is hidden.
- `archived_at <= now - 90 days`: delete the R2 object and the live event rows
  (notification and assignment email deliveries, assignments, draw revisions,
  draw, invitations, wishlists, participants, budget, event).
- The daily cron runs at 03:17 UTC in production; staging keeps it disabled.
- Archive objects are never served by the application.

## Local development email stub

`npm run dev:worker` starts `dev/fmail-stub` alongside the app Worker through
the local-only `env.development` Wrangler environment. The stub implements the
FMail RPC `sendEmail(input)` contract, returns `SENT`, and keeps the last 50
captured messages in memory (no delivery, no disk persistence; reloading clears
them). It also exposes `listEmailPreviews` and `getEmailPreview` for the
development-only `/api/dev/email-previews` handlers so invitation HTML can be
previewed in a browser. The preview response uses a script-free CSP allowing
only inline styles and data/HTTPS images. Staging and production use their
FMail Workers and the preview route returns 404.

## Threat notes

- CSRF: `SameSite=Lax` session cookie + `Origin` allowlist + JSON-only
  mutations (forces preflight cross-origin).
- Open redirects: `returnTo` accepts only same-site absolute paths.
- Invitation tokens are bearer secrets during their lifetime; never logged and
  only stored hashed. A resend rotates the token; open links stay valid for
  multiple users but expire with the invitation deadline.
- Authenticated/personalized responses use `Cache-Control: no-store`.
- CSP, HSTS (production), `nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, `frame-ancestors 'none'`.
- Static SPA responses get the same baseline from `public/_headers`
  (plus `X-Robots-Tag: noindex`; `robots.txt` disallows crawling). The public SPA
  shell at `/` is cached for 5 minutes with `must-revalidate`; hashed assets
  under `/assets/*` are cached immutably. Private pages contain no user-specific
  HTML; all personalized data comes from no-store API calls.
- Error logs contain event names/statuses and stable email reason codes, never
  tokens, emails, names, wishlists, or assignments. Assignment email bodies,
  addresses, and receiver names are not logged.
- Assignment emails are branded HTML via FMail RPC; every dynamic value is
  escaped (`escapeHtml`) before insertion, the receiver name stays out of the
  subject, and only the giver's own assignment is included. `EMAIL_FROM` must
  match FMail's `ALLOWED_SENDERS`; the Service Binding RPC consumer must be
  allowlisted in FMail.
- Wishlist text is user content: Vue escapes interpolation, there is no
  `v-html`, and the API accepts only plain text with a 2,000-character limit.
  Removed participants' hints are filtered out of event views.
- Brand identity, assets, contrast, motion, and voice are documented in
  [docs/brand.md](brand.md); tokens and assets are static and require no
  external hosts.
- Staging Access bypass/misconfiguration fails closed in the Worker; the
  staging AUD placeholder fails closed until replaced at deploy time.
  `workers_dev` and preview URLs are disabled so Access cannot be bypassed via
  an alternate hostname.
