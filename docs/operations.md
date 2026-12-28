# Operations and deployment

Detailed deployment guides live in [docs/deploy/README.md](deploy/README.md):
[Google OAuth](deploy/google-oauth.md),
[Cloudflare Access](deploy/cloudflare-access.md),
[infrastructure](deploy/infrastructure.md), [runbook](deploy/runbook.md), and
[checklists](deploy/checklists.md). Authentication design and future provider
extension points are in [docs/auth.md](auth.md); brand tokens, assets, voice,
and motion are in [docs/brand.md](brand.md).

## Environments

| Setting           | Local (`wrangler dev`)                                       | Staging                                                              | Production                                                   |
| ----------------- | ------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| Worker            | `amigo-secreto`                                              | `amigo-secreto-staging`                                              | `amigo-secreto-production`                                   |
| Hostname          | `http://localhost:8787`                                      | `https://amigosecreto-staging.filipefariasc.dev`                     | `https://amigosecreto.filipefariasc.dev`                     |
| Access            | disabled                                                     | Cloudflare Access + Worker JWT verification (`ACCESS_REQUIRED=true`) | disabled (public for invitees)                               |
| App session TTL   | `SESSION_TTL_DAYS=30`                                        | 6 hours (`SESSION_TTL_HOURS=6`)                                      | 30 days default                                              |
| D1                | local SQLite state                                           | `amigo-secreto-staging`                                              | `amigo-secreto-production`                                   |
| R2                | local bucket                                                 | `amigo-secreto-archive-staging`                                      | `amigo-secreto-archive-production`                           |
| Email             | `fmail-dev-stub` RPC binding (local preview; never deployed) | `fmail-staging` RPC Service Binding + `EMAIL_FROM` secret            | `fmail-production` RPC Service Binding + `EMAIL_FROM` secret |
| `APP_ORIGIN`      | `http://localhost:8787`                                      | staging URL                                                          | production URL                                               |
| `ARCHIVE_ENABLED` | `false`                                                      | `false`                                                              | `true`                                                       |
| Cron              | none                                                         | none                                                                 | daily 03:17 UTC                                              |
| Google project    | optional local client                                        | `amigo-secreto-staging` (testing)                                    | `amigo-secreto-production` (published)                       |

Never share D1 databases, R2 buckets, Google clients, SSE-C keys, or email
credentials between environments. `workers_dev` and `preview_urls` are disabled
so only the custom-domain hostnames exist. `wrangler.jsonc` is ignored and holds
the real resource IDs locally; `wrangler.jsonc.example` is the committed
placeholder template. Fresh clones copy the example before running any Wrangler
command.

## 1. Cloudflare resources

```bash
npx wrangler d1 create amigo-secreto-staging
npx wrangler d1 create amigo-secreto-production
npx wrangler r2 bucket create amigo-secreto-archive-staging
npx wrangler r2 bucket create amigo-secreto-archive-production
```

Copy each `database_id` into `wrangler.jsonc` under the matching environment.
The repository ships all-zero placeholder UUIDs on purpose: deployment fails
until real IDs are supplied.

### Email Worker bindings

`services[].service` takes the **Worker script name**, not the numeric Worker
ID. Resolve the name from the Worker ID in the dashboard (Workers & Pages →
select the Worker → its name), then update:

```jsonc
"services": [{ "binding": "EMAIL", "service": "<staging-email-worker-name>" }]
```

Repeat for production. Keep one email Worker per environment; the main Worker
only ever sees the binding. The binding uses FMail's Worker RPC method
(`sendEmail`), not the HTTP endpoint; confirm the main Worker is allowlisted as
an RPC consumer in the FMail deployment configuration.

The `env.development` environment is local-only and is never deployed. It binds
`EMAIL` to `fmail-dev-stub`, which `npm run dev:worker` starts alongside the
app (`dev/fmail-stub/`). Staging and production override `EMAIL` with the real
FMail Workers and keep the local stub out of their deployments. With a
non-empty `EMAIL_FROM` in `.dev.vars`, local invitation emails are captured in
memory and previewed at `http://localhost:8787/api/dev/email-previews`; leave
`EMAIL_FROM` empty to exercise the disabled/link-only state locally.

## 2. Secrets

```bash
# once per environment
npx wrangler secret put GOOGLE_CLIENT_ID --env staging
npx wrangler secret put GOOGLE_CLIENT_SECRET --env staging
npx wrangler secret put ARCHIVE_SSEC_KEY --env staging
npx wrangler secret put EMAIL_FROM --env staging

# generate the SSE-C key: 64 hexadecimal characters (32 bytes)
openssl rand -hex 32
```

Repeat with `--env production`. `EMAIL_FROM` must be a verified sender address
present in that environment's FMail `ALLOWED_SENDERS`; keep real addresses out
of the repository. Missing `EMAIL_FROM` or the `EMAIL` binding disables email
sending: invitation emails record `disabled` (the UI shows the link-only
message), assignment deliveries stay pending without failing the draw, and
staging/production log `email_transport_disabled`. Important:

- The R2 Workers API expects SSE-C keys as 64-char hexadecimal strings, not
  base64. Base64 keys fail with `SSE-C Key has invalid format`.
- Losing the key makes archived objects unrecoverable. Store it in the approved
  secret manager with an owner and rotation record.
- Rotating the key requires re-encrypting existing objects; deleting the old key
  first destroys access to the archive.

Production must not have `ALLOW_DEV_LOGIN`; even if set, it is ignored when
`APP_ENV=production`.

## 3. Google OAuth

For each environment, create an OAuth client (Web application) with scopes
`openid email profile` and the exact redirect URI:

```
<APP_ORIGIN>/api/auth/google/callback
```

`APP_ORIGIN` is set in `wrangler.jsonc` (`vars`). Mismatched origins produce
`redirect_uri_mismatch` at Google. `amigo-secreto-staging` uses a testing
consent screen (add reviewers as test users; they also need the staging
Cloudflare Access allowlist). `amigo-secreto-production` uses a published
consent screen. Full procedure, secrets, verification, and rotation:
[deploy/google-oauth.md](deploy/google-oauth.md).

## 4. Database migrations

In CI, the deploy job for each environment applies pending migrations
immediately before deploying that environment's Worker
([GitLab CI/CD](deploy/gitlab-ci.md)). Manual fallback:

```bash
npm run db:migrate:staging
npm run db:migrate:production
```

Migrations are additive or data-preserving. Expand first, deploy code, contract
later; never drop columns while an older Worker version may still serve
traffic. Roll back code before rolling back schema, and never run a destructive
migration without a verified export.

Migration `0002_auth_identities.sql` is an expand step:

1. It creates `auth_identities` and backfills it from `users.google_sub`
   (`dev:` rows → provider `dev` with the prefix stripped; others → `google`).
2. It adds `oauth_states.provider` with default `google` so older inserts still
   work during rollout.
3. The Worker dual-writes `users.google_sub` for rollback compatibility.
4. Contract (not yet written): after every live Worker version uses
   `auth_identities`, remove the legacy lookup/dual-write and drop
   `users.google_sub` in a separate migration. Do not include that drop in the
   same deploy that introduces the new code.

Migration `0003_gift_rules_and_wishlists.sql` adds the optional
`event_budgets` and `participant_wishlists` tables. It is additive and safe to
roll back at the code level; no contract migration is needed. Apply migrations
before deploying the Worker that reads the new tables.

Migration `0004_assignment_email_deliveries.sql` adds the per-assignment email
outbox table. It is additive and required before deploying the Worker that
creates delivery rows during draw; older Workers keep working after it.

Migration `0005_invitation_email_disabled.sql` adds `disabled` to the
`invitations.email_status` CHECK constraint by rebuilding the table and copying
every existing invitation unchanged. No table references `invitations`; the
previous status values remain valid, so apply it before deploying the Worker
that records `disabled`, and older Workers keep working after it.

Migration `0006_open_invites_and_email_resend.sql` adds `kind`,
`email_last_attempt_at`, and `email_attempts` with additive `ALTER TABLE`
statements, backfills attempted emails, and adds a partial unique index for one
active open link per event. Apply it before deploying the Worker that creates
open links or resends invitations; older Workers keep working after it.

Migration `0009_oauth_state_browser_binding.sql` adds the nullable
`oauth_states.browser_hash` column. Rows created before the deploy have no
binding and are rejected by the new callback path, so restart any in-flight
Google login after applying it; older Workers keep working (they ignore the
column).

Migration `0010_rate_limit_buckets.sql` creates the fixed-window counter table
used by per-IP and per-user rate limits. It is additive; apply it before
deploying the Worker that enforces limits. Without the table, limited endpoints
would fail, so migrate first.

Migration `0012_removal_redraw_notifications.sql` adds
`participants.removal_reason`, `draws.revision`/`strategy`/`updated_at`/
`last_transition_id`, and the `draw_revisions` and
`notification_email_deliveries` tables. It is additive: older Workers ignore
the new columns and tables. Apply it before deploying the Worker that supports
post-draw removal and lifecycle notifications. Existing draws default to
revision 1 / strategy `initial`; existing events keep working unchanged. See
[ADR 0016](adr/0016-participant-exit-redraw-notifications.md).

Migration `0013_event_confirmation.sql` adds the nullable
`events.confirmed_at` overlay and backfills every existing `drawn` event
(`COALESCE(drawn_at, updated_at, created_at)`), so existing assignments and
pending assignment emails keep working. It is additive and does not rebuild
`events`. Apply it before deploying the Worker that understands confirmation.
See [ADR 0018](adr/0018-event-confirmation.md).

## 5. Deploy

Standard path: the GitLab pipeline ([GitLab CI/CD](deploy/gitlab-ci.md)).
Pushing to `staging` migrates and deploys staging automatically; on `main`,
`deploy_production` is manual and requires approval. The pipeline applies D1
migrations immediately before each deploy.

Manual fallback:

```bash
npm run deploy:staging     # build + wrangler deploy --env staging
# smoke test staging with non-production accounts
npm run deploy:production  # after approval
```

Staging is reachable only through Cloudflare Access and the Worker verifies the
Access JWT on every route; replace the `ACCESS_AUD` placeholder in
`wrangler.jsonc` before deploying staging (see
[deploy/cloudflare-access.md](deploy/cloudflare-access.md)). Production is
public-facing for invitees and has no Access application. See
[deploy/runbook.md](deploy/runbook.md) and
[deploy/checklists.md](deploy/checklists.md) for the full sequence.

Staging smoke checklist:

1. `/`, `/privacy`, and `/terms` render in the brand style and pt-BR with
   correct titles, visible last-updated dates, and working footer links without
   an app session (on staging the Cloudflare Access login still applies first).
2. `/dashboard` and event pages redirect to login when signed out; Google login
   returns to the intended page and sets a session cookie.
3. Create an event with and without a BRL gift range (minimum/maximum fields,
   no enable checkbox); verify the stored times in UTC and the range on the
   event page.
4. Add a participant wishlist (“Deixar uma pista”); verify it is visible to
   accepted members and not exposed on the invitation preview; edit it and see
   “Pista guardada.”.
5. Create an invitation with and without email; verify FMail accepts the
   branded HTML RPC request (or records `failed`) and that the preview shows the
   budget but no wishlists.
6. Open the link while signed out → Google → confirmation screen.
7. Accept, try the link again → revoked/already-member alerts.
8. Add three more participants (minimum four including the organizer) and draw.
   Verify the sealed envelope stays closed until “Abrir meu amigo secreto”,
   reveals the recipient and their latest hint, and respects reduced motion.
   Before confirmation, verify participants already see their assignment but no
   assignment email was sent and the organizer email summary is absent.
9. Confirm the draw. Verify each participant received only their own recipient
   in the branded HTML email through FMail, and the organizer summary shows sent
   counts. Trigger a retry when pending/failed/unknown counts exist: verify the
   confirmation prompt, cancel performs no request, and confirm re-checks/re-sends
   without resending sent rows. Check “Quem começa a presentear?” changes only
   locally and resets on reload.
10. Participant sees only their own assignment; organizer map follows the
    configured reveal setting; settings/budget are locked after the draw and
    every mutation (reschedule, removal, exit, invitations, draw) is locked after
    confirmation, while wishlist edits and cancellation still work.
11. Before confirming, create a personal invitation after the draw (it expires
    at the event start and makes the draw stale), verify confirmation returns
    `assignment_structure_stale`, then resolve with “Sortear novamente” or
    “Reparar corrente” and confirm. Removal without a strategy leaves the draw
    stale without sending assignment emails; cancellation suppresses pending
    assignment emails.
12. Reschedule while collecting: as organizer, use “Alterar data e prazo” to
    change the event start/deadline (try an earlier deadline too). Verify the
    new dates for organizer and participants, pending invitations follow the
    new deadline (including a pending link whose old deadline had passed),
    consumed/revoked links stay terminal, no email is sent, and the control is
    hidden for participants and after the draw.
13. Check the public `/` response has `Cache-Control: public, max-age=300,
must-revalidate` while `/api/*` stays `no-store` and hashed assets remain
    immutable.
14. Archive job behavior: trigger it only with disposable staging data; snapshot
    schema version 4 includes budget, hints, and `confirmedAt`, and purge removes
    them plus email delivery rows.

### Legal pages

`/` (public landing), `/privacy` (privacy policy), and `/terms` (terms of
service) are public SPA routes in Brazilian Portuguese. `/privacy` and
`/terms` are linked from the footer and rendered without app login; they are a
product draft, not legal advice. The controller/operator, contact e-mail,
location, and dates are constants in `src/lib/legal.ts`; update the
last-updated date there whenever the legal text changes, and keep
[docs/privacy.md](privacy.md) aligned. Do not add analytics or tracking scripts
to these pages.

The brand system is token-driven in `src/styles.css` with self-hosted Fraunces
(`public/fonts/`), the owner-supplied circular badge logo
(`public/brand/amigo-secreto-logo.{png,webp}`), and static SVG art
(`public/brand/`). No external font or image hosts are used; keep `font-src
'self'` in CSP. Brand assets are additive and roll back with the frontend
deploy; see [docs/brand.md](brand.md). The footer reads “Amigo Secreto ·
amizade é tudo · © 2026 Filipe Farias Chagas”.

## 6. Rollback

Preferred: revert the offending commit and let the pipeline deploy the reverted
code forward. For an immediate Worker rollback, the deployment ID must be
chosen manually:

```bash
npx wrangler deployments list --env production
npx wrangler rollback <deployment-id> --env production
```

- Cancellation (migration 0011) is additive: an older Worker ignores
  `events.cancelled_at`. Rolling back while cancelled events exist would let
  them accept mutations again; prefer rolling forward. Invitation rows revoked
  by cancellation stay revoked under any Worker version.
- Post-draw removal (migration 0012) is additive. An older Worker ignores the
  revision metadata and notification outbox: it sees the current assignment
  rows (already rewritten) and the removed memberships, so the event stays
  consistent. It will not send lifecycle notices queued by the newer Worker;
  the cron of the rolled-forward version does. Rolling back does not restore
  superseded assignment pairs (they are intentionally deleted).
- Event rescheduling (ADR 0017) has no schema migration. Rolling back the
  Worker/UI is safe: rescheduled times and synced invitation expiries live in
  existing columns and are read by older Workers. The previous schedule is not
  retained, and the reschedule endpoint disappears on rollback.
- Draw confirmation (migration 0013, ADR 0018) is additive, but an older Worker
  ignores `events.confirmed_at`: it treats confirmed events as `drawn`, drops
  the freeze, and does not apply the new assignment-email filters (it could send
  rows for unconfirmed or cancelled events). Roll forward rather than rolling
  back once confirmation has been used; if a rollback is unavoidable, stop
  assignment-email activity for the affected window and re-verify after
  redeploying the new Worker. Existing assignments and confirmed delivery rows
  remain valid in both versions.
- Worker rollback is safe for additive or data-preserving schema changes.
  Rolling back to the pre-0002 Worker keeps working because `auth_identities`
  is additive, `oauth_states.provider` has a default, and the new Worker
  dual-writes `users.google_sub`. The pre-0003 Worker keeps working after
  migration 0003 because `event_budgets` and `participant_wishlists` are new
  tables, the pre-0004 Worker keeps working after migration 0004 because
  `assignment_email_deliveries` is a new table, and migration 0005 keeps all
  previous invitation status values valid. Pending deliveries keep their
  idempotency keys across rollback/retry.
- Do not roll back a schema that new data already depends on; restore from the
  pre-change export instead. Never drop `users.google_sub` until no rollback
  target that reads it remains in service.
- A completed draw must never be regenerated during rollback. The unique draw
  row and assignments remain authoritative.
- R2 archive writes are idempotent per event key (`events/<id>.json`).
- Staging Access configuration (AUD tag, team domain, allowlist) is managed in
  Cloudflare and `wrangler.jsonc`; mismatches fail closed. See
  [deploy/cloudflare-access.md](deploy/cloudflare-access.md).

## 7. Email contract

The app calls the environment FMail Worker through the `EMAIL` Service Binding
RPC method `sendEmail(input)` (FMail contract v1.3.0; local types in
`worker/email/fmail-contract.ts`). Both invitation and assignment emails use
direct `SendEmailRequest` branded HTML content (`contentType: 'text/html'`); no
stored/inline template is used. The app owns email markup and escapes every
dynamic value (`escapeHtml`), uses inline styles/table layout and the brand
palette (`#FAF6F0`, `#1B3B2B`, `#C83E37`), and includes no external images or
tracking pixels. FMail does not sanitize caller markup.

```json
{
  "idempotencyKey": "invitation:<invitation-id>",
  "from": "<EMAIL_FROM>",
  "fromDisplayName": "Amigo Secreto",
  "to": "friend@example.com",
  "subject": "Convite para o Amigo Secreto: Christmas 2030",
  "content": "<!doctype html>...",
  "contentType": "text/html"
}
```

Assignment email details:

- One outbox row is created atomically with each assignment inside the draw
  batch. The initial key is `assignment-email:<assignment-id>:1`.
- Each participant receives only their own recipient name, event link, and
  event date/time; the subject omits the receiver name, and wishlists/maps are
  never included.
- `SENT` → `sent`; `PENDING`/transport failure → `pending` with the same key
  and exponential backoff; `FAILED`/`ERROR` → `failed` (manual retry uses a new
  attempt key `:2`, `:3`, …); `UNKNOWN` → `unknown` (manual retry reuses the
  same key and payload, never auto-resends).
- The daily cron retries due pending deliveries. The organizer's “Verificar e
  reenviar e-mails” action asks for confirmation, then calls
  `POST /api/events/:eventId/assignment-emails/retry`; already-sent rows are
  never resent.
- Missing `EMAIL`/`EMAIL_FROM` leaves draws successful and deliveries pending;
  invitation emails record `disabled` and the organizer sees a link-only
  message. The invitation is still created and the link is returned to the
  organizer. Staging and production log `email_transport_disabled`; local
  development and tests do not.
- Invitation `emailDelivery` is `not_requested` (no email requested), `disabled`
  (transport missing), `sent`, or `failed` (FMail unreachable or rejected). The
  organizer UI shows a check for `sent`, the link-only message for `disabled`,
  and the link plus failure message for `failed`.
- Organizers may resend an invitation email after `sent` only, and only six
  hours after the last attempt. The endpoint returns `email_resend_cooldown`
  with `resendAvailableAt` before then, rotates the token (the old link stops
  working), and allocates a fresh FMail idempotency key. The UI requires a
  modal confirmation. A missing transport returns `email_not_configured`. Open
  links have no email and cannot be resent.
- A `failed` invitation email cannot be resent (`email_delivery_rejected`).
  The organizer uses “Gerar novo link” instead: `POST
/api/events/:eventId/invitations/:invitationId/link` rotates the token of an
  active invitation without sending email and returns the new URL for copying
  or WhatsApp sharing. Rotating an already-emailed invitation is confirmed in
  the UI because it invalidates the emailed link.
- Local development uses `dev/fmail-stub` (bound only in `env.development`).
  Captured emails are previewed at `/api/dev/email-previews`; the route and stub
  return 404 / are never deployed outside local development. The stub keeps at
  most 50 messages in memory and clears them on restart.
- The app never receives provider credentials, and FMail owns provider
  delivery, quota, suppression, and deduplication. Logs contain only status,
  error code, and request id—never addresses, names, subjects, or bodies.
- Prerequisites: the app Worker must be allowlisted as an FMail RPC consumer,
  and `EMAIL_FROM` must match `ALLOWED_SENDERS`.

Lifecycle notification details (`notification_email_deliveries`):

- Kinds: `participant_left` (to the organizer), `participant_removed` (to the
  removed participant), `event_cancelled` (one per active non-organizer
  participant at cancellation time).
- Keys are stable and deterministic per subject:
  `notification:participant-left:<participant-id>:<removed-at>`,
  `notification:participant-removed:<participant-id>:<removed-at>`, and
  `notification:event-cancelled:<event-id>:<participant-id>`. A repeated
  cancellation or replayed batch inserts nothing.
- Messages contain the event title/date and only the recipient's own context;
  exit notices also name the participant who left. No assignment, wishlist, or
  other participant's secret is ever included.
- Status handling matches assignment emails (`sent`, `pending` with backoff,
  `failed`, `unknown`). The action that queued the row is already committed, so
  delivery failures never roll it back; pending rows are retried by the daily
  cron. Missing `EMAIL`/`EMAIL_FROM` leaves rows pending.
- Rows are deleted with the event at purge.

## 8. Retention job

Production cron: `17 3 * * *` (03:17 UTC):

- Retry due pending assignment email deliveries with their existing idempotency
  keys (bounded batch).
- Retry due pending lifecycle notification emails the same way
  (`notification_email_retry_run` / `notification_email_retry_failed`).
- Revoke invitations left active on cancelled events (idempotent reconciliation;
  the cancellation request already revokes immediately). Logs
  `cancelled_event_invitations_revoked` with a count only; failures log
  `cancelled_event_revocation_retry_failed`.
- Archive events whose `starts_at` is ≥90 days in the past.
- Purge events archived ≥90 days ago (R2 object + D1 rows, including email
  delivery rows, draw revisions, and notification outbox rows).
- Prune expired sessions, OAuth state, and stale rate-limit windows.

Failure behavior: if `ARCHIVE_SSEC_KEY` is missing/invalid or the R2 write
fails, the event is **not** hidden. Check logs for
`archive_key_missing_or_invalid` and retry after fixing the secret.

## 9. Observability and abuse controls

- `observability.enabled` is on; use `npx wrangler tail --env production`
  (or `--env staging`).
- Alert on 5xx, `archive_key_missing_or_invalid`, `email_transport_disabled`,
  repeated `invitation_email_unreachable`, `cancelled_event_revocation_retry_failed`,
  `assignment_email_not_sent`,
  `assignment_email_unreachable`, `assignment_email_delivery_error`,
  `assignment_email_retry_failed`, `notification_email_not_sent`,
  `notification_email_unreachable`, `notification_email_retry_failed`,
  `post_action_email_delivery_error`, and spikes of staging `access_denied`
  warnings (the warning logs only stable reason codes/status, never the token,
  address, or receiver name).
- Built-in abuse controls: fixed-window rate limits are enforced in the Worker
  and stored in D1 `rate_limit_buckets` (see `worker/http/rate-limit.ts`).
  Anonymous endpoints (`/api/auth/*`, invitation preview/accept) are limited per
  IP; signed-in actions (event creation/reschedule, invitation creation/resend,
  draw, draw resolution, draw confirmation, participant exit/removal,
  assignment-email retry) are limited per user.
  Exceeding a limit returns `429` `rate_limited` with a `Retry-After` header.
  Raw IP addresses are never stored, only a SHA-256 digest, and buckets are
  pruned after 24 hours. The IP limits require `CF-Connecting-IP`, which
  Cloudflare sets in deployed environments but not under `wrangler dev`/tests,
  so local runs are not limited.
- Consider adding Cloudflare edge rate limiting or Turnstile if `/api/auth/*`
  ever draws sustained scripted traffic; the Worker limits are per-request D1
  counters, not a substitute for edge bot management.
- Logs exclude tokens, emails, and assignments. Invitation tokens are part of
  the URL path, so restrict log retention/export for this Worker; tokens are
  single-use and expire at the deadline.
- `public/_headers` sets CSP/security headers on static routes and
  `X-Robots-Tag: noindex`; `robots.txt` disallows crawling. The public `/` SPA
  shell is cached for 5 minutes (`public, max-age=300, must-revalidate`);
  `/assets/*` is immutable; API/personalized responses stay `no-store` and
  private pages contain no user-specific HTML.

## 10. Backup

The R2 archive is a retention artifact, not a live backup. Take periodic
logical backups before risky migrations:

```bash
npx wrangler d1 export amigo-secreto-production --remote --output backup.sql
```

Store backups encrypted and outside the application account.

## 11. Cost

Forecast (recheck current pricing at deploy time):

| Usage                                    | Monthly                     |
| ---------------------------------------- | --------------------------- |
| Workers Free within daily limits         | $0                          |
| Workers Paid minimum (predictable quota) | ~$5                         |
| D1 within included rows/storage          | $0                          |
| R2 ≤10 GB, ≤1M Class A, ≤10M Class B     | $0                          |
| Domain (optional)                        | registration/renewal        |
| Email provider                           | depends on the email Worker |

Practical budget: **$5/month**, with a **$15/month** ceiling for small growth and
a **$30/month** alert threshold. Configure a Workers spending limit and R2
usage alerts. Staging invokes the Worker for static routes because Access
verification requires `run_worker_first: true`; production serves static assets
at the edge. Excluded: taxes, domain, paid observability.

## 12. Local parity gaps

- Miniflare validates SSE-C calls but not real bucket policies, key rotation, or
  IAM.
- Google's real token exchange is only testable in staging.
- Email delivery, FMail RPC allowlisting, quotas, and provider deduplication
  require the real FMail Workers; tests use a fake `sendEmail` binding.
- Edge WAF/rate limiting is not emulated.
- HTTP caching headers from `public/_headers` can be checked locally with
  Wrangler, but Cloudflare edge caching behavior is verified in staging.
