# Architecture

## Request path

```mermaid
flowchart LR
  B[Browser SPA] -->|HTTPS| W[Cloudflare Worker]
  W -->|static assets| A[dist/]
  W -->|JSON /api/*| H[HTTP layer]
  H --> D[Domain rules]
  H --> DB[(D1)]
  H --> S[Session + OIDC adapter]
  S --> G[Google OIDC]
  W -->|service binding| E[Email Worker per env]
  C[Cron 03:17 UTC] --> R[Retention service]
  R -->|SSE-C AES-256| O[(R2 archive)]
  R --> DB
```

One deployable Worker serves the built SPA and the API. `run_worker_first` is
limited to `/api/*`; everything else is served from the asset binding with
single-page-application fallback.

## Layers

| Path              | Responsibility                                                        |
| ----------------- | --------------------------------------------------------------------- |
| `src/`            | Vue views, router, API client, session state, formatting              |
| `shared/`         | Zod input contracts and API DTO types shared by both sides            |
| `worker/app.ts`   | Routing, CSRF/origin checks, session resolution, error mapping        |
| `worker/http/`    | Responses (JSON + RFC 9457-style problems), cookies, security headers |
| `worker/auth/`    | Google OIDC adapter, ID-token verification, sessions                  |
| `worker/domain/`  | Pure rules: timezone conversion, draw, tokens, eligibility            |
| `worker/data/`    | D1 SQL adapters and row mappers                                       |
| `worker/api/`     | Use cases: events, invitations, participants, assignments             |
| `worker/email/`   | Service-binding transport for invitation email                        |
| `worker/archive/` | Snapshot builder and 90+90-day retention job                          |

Dependencies point inward: `api` may use `data` and `domain`, `domain` imports
neither HTTP nor D1. The draw algorithm and timezone conversion are pure and
tested without the Workers runtime.

## Data model

`users` (Google subject, name, email, photo), `sessions` (hashed opaque token),
`oauth_states` (hashed state + nonce + PKCE verifier), `events`,
`participants`, `invitations`, `draws`, `assignments`.

Key constraints:

- `users.google_sub` unique; email/name/photo are mutable profile attributes.
- `participants(event_id, user_id)` unique; role `organizer|participant`,
  status `accepted|removed`.
- `invitations.token_hash` unique; raw tokens are never stored.
- `draws.event_id` unique: one draw per event.
- `assignments` unique giver and receiver per event, plus
  `CHECK (giver <> receiver)`.

All timestamps are ISO-8601 UTC strings. Personal data is intentionally minimal.

## Authentication and sessions

1. `GET /api/auth/google/start` creates random `state`, `nonce` and PKCE
   verifier; only the state hash is stored, with a 10-minute expiry.
2. Google redirects to `GET /api/auth/google/callback`.
3. The Worker validates the ID token signature against Google JWKS, plus
   `iss`, `aud`, `exp`, `iat`, `nbf`, `azp`, `nonce`, and requires a verified
   email and `sub`. JWKS/discovery are cached in-isolate for one hour.
4. A random 32-byte session token is stored in a `HttpOnly`, `SameSite=Lax`
   cookie. Only its SHA-256 hash is persisted, with a 30-day expiry.
5. Logout deletes the session row and clears the cookie.

Dev login creates `google_sub = dev:<email>` and is refused when
`APP_ENV=production`, regardless of the flag.

## Invitation lifecycle

- Organizer creates a link; a random 32-byte token is returned once and only
  its SHA-256 hash is stored. Expiry equals the event invitation deadline.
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
- A participant removed before the draw can rejoin only through a new valid
  invitation (organizer-controlled).

## Draw invariants

Eligibility is server-authoritative:

- event status is `collecting`;
- `now >= invitation_deadline`;
- at least three accepted participants.

Execution:

1. Atomically claim the event: `UPDATE ... SET status='drawing' WHERE
status='collecting'`. Concurrent callers lose the claim.
2. Generate a derangement with Sattolo's algorithm over participant ids: one
   single cycle, so every giver receives exactly once and nobody draws
   themselves. Randomness comes from `crypto.getRandomValues` with rejection
   sampling.
3. Commit in one atomic D1 batch: draw row, all assignments, status `drawn`.
   Unique constraints prevent partial/duplicate state. Failures release the
   claim; a stale claim can be retaken after 60 seconds.

Visibility: each participant can query only their own assignment. The
organizer map is returned only when `reveal_to_organizer=1` and the draw exists.
The setting can change only while `collecting`.

## Time model

- The organizer submits `YYYY-MM-DDTHH:mm` plus an IANA timezone.
- The server converts wall time to UTC using `Intl` offsets and rejects
  daylight-saving gaps instead of silently shifting the event. Ambiguous
  fall-back times resolve to the earlier instant.
- The deadline must be in the future and before the event start.
- Every display includes the event timezone and, when different, the viewer's
  current browser timezone.

## Retention

- `starts_at <= now - 90 days` and no archive yet: serialize the event snapshot
  and write it to R2 with SSE-C, then mark the event `archived`. Only after a
  successful write is the event hidden. If the key is missing or invalid,
  nothing is hidden.
- `archived_at <= now - 90 days`: delete the R2 object and the live event rows
  (assignments, draw, invitations, participants, event).
- The daily cron runs at 03:17 UTC in production; staging keeps it disabled.
- Archive objects are never served by the application.

## Threat notes

- CSRF: `SameSite=Lax` session cookie + `Origin` allowlist + JSON-only
  mutations (forces preflight cross-origin).
- Open redirects: `returnTo` accepts only same-site absolute paths.
- Invitation tokens are bearer secrets during their lifetime; never logged and
  only stored hashed.
- Authenticated/personalized responses use `Cache-Control: no-store`.
- CSP, HSTS (production), `nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, `frame-ancestors 'none'`.
- Static SPA responses get the same baseline from `public/_headers`
  (plus `X-Robots-Tag: noindex`; `robots.txt` disallows crawling). Hashed assets
  under `/assets/*` are cached immutably.
- Error logs contain event names/statuses, never tokens, emails, or assignments.
