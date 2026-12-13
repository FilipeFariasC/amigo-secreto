# Secret Santa

A small, private Secret Santa organizer. Create an event, invite your group with
single-use links, wait for the deadline, then draw names exactly once. Every
participant sees only their own recipient — unless the organizer explicitly
opted in to seeing the full map before the draw.

Built with Vue 3, TypeScript, Cloudflare Workers (static assets + API), D1, R2
(SSE-C), Google OIDC, and an existing per-environment email Worker reached
through a service binding.

## Features

- Google sign-in (OIDC Authorization Code + PKCE) with server-side sessions.
- Multiple events per organizer.
- Unique, hashed, single-use invitation links. Authentication is required before
  the link can be used; unauthenticated visitors are redirected to Google and
  returned to the confirmation screen.
- Invitation deadline per event. Names can only be drawn after it passes.
- Minimum of three accepted participants; organizer can remove participants
  before the draw.
- Draw is atomic and idempotent: one-to-one assignments, no self-assignment,
  single cycle (Sattolo). It cannot run twice.
- Assignments are private by default. The organizer reveal map is opt-in at
  event creation/settings and locked once the draw happens.
- Organizer enters local date/time with an IANA timezone; the server stores UTC
  and every viewer sees it converted to their own browser timezone.
- Optional invitation email through the environment's email Worker; the link is
  still returned to the organizer when email delivery fails.
- 90 days after the event starts, data leaves the live app and is archived in R2
  with SSE-C (AES-256). After another 90 days the archive object and live rows
  are deleted.

## Stack

| Layer    | Choice                                                                   |
| -------- | ------------------------------------------------------------------------ |
| Frontend | Vue 3 + TypeScript + Vite (`src/`)                                       |
| API      | Cloudflare Worker with static assets (`worker/`)                         |
| Database | Cloudflare D1 (`migrations/`)                                            |
| Archive  | Cloudflare R2 with SSE-C AES-256                                         |
| Auth     | Google OIDC, opaque session cookie hashed in D1                          |
| Email    | Service binding to the existing staging/production email Worker          |
| Tests    | Vitest: pure unit tests + Worker integration tests (D1, R2, real Worker) |

## Local development

Prerequisites: Node.js >= 22.19 (Wrangler requirement), npm, no cloud account
needed for the default flow.

```bash
npm ci
cp .dev.vars.example .dev.vars   # already present in a checked-out workspace
npm run db:migrate:local
npm run build
npm run dev:worker               # http://localhost:8787 (SPA + API)
```

For HMR on the frontend, run two terminals:

```bash
npm run dev:worker   # API on :8787
npm run dev          # Vite on :5173, /api proxied to :8787
```

Development sign-in is enabled by `ALLOW_DEV_LOGIN=true` outside production.
The login page shows a test-user form; no Google credentials are required.

### Real Google login locally (optional)

1. Create a Google OAuth client (Web application).
2. Add `http://localhost:8787/api/auth/google/callback` as an authorized
   redirect URI.
3. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.dev.vars`.
4. Keep `APP_ORIGIN=http://localhost:8787` so the callback origin matches.

## Scripts

| Command                                        | Purpose                                                      |
| ---------------------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                                  | Vite dev server (:5173)                                      |
| `npm run dev:worker`                           | Wrangler local runtime (:8787) with assets + API             |
| `npm run build`                                | Build the SPA into `dist/`                                   |
| `npm run typecheck`                            | vue-tsc (app) + tsc (worker, tests)                          |
| `npm run lint`                                 | ESLint                                                       |
| `npm run format` / `format:check`              | Prettier                                                     |
| `npm run test:unit`                            | Pure domain tests (draw, timezones, tokens, rules, security) |
| `npm run test:worker`                          | Integration tests in the Workers runtime with local D1/R2    |
| `npm run check`                                | format check + lint + typecheck + all tests + build          |
| `npm run db:migrate:local`                     | Apply D1 migrations to the local database                    |
| `npm run deploy:staging` / `deploy:production` | Build and deploy (placeholders below must be filled)         |

All tests run offline. The Google flow is exercised through the dev login; the
Google token verification path itself is unit-shaped but not covered by an
automated integration test (see limitations).

## API surface

The SPA talks to a same-origin JSON API. Sessions are `HttpOnly`
`SameSite=Lax` cookies; mutations require a trusted `Origin` and
`Content-Type: application/json` (CSRF defence). Full contract:
[docs/api.md](docs/api.md).

## Deployment summary

1. Create D1 databases and R2 buckets for staging and production.
2. Replace the all-zero D1 IDs and bucket names in `wrangler.jsonc`, plus the
   email Worker service names (service bindings require the Worker script name,
   not the numeric Worker ID).
3. Set `APP_ORIGIN` per environment and register the exact Google redirect URI.
4. Store secrets with `wrangler secret put`:
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ARCHIVE_SSEC_KEY` (64 hex chars).
5. Apply migrations, deploy the email Worker contract compatibility, deploy the
   app, and smoke-test with non-production data.

Detailed runbook, rollback, email contract, retention and cost notes:
[docs/operations.md](docs/operations.md).

## Documentation

- [Architecture and invariants](docs/architecture.md)
- [HTTP API](docs/api.md)
- [Operations and deployment](docs/operations.md)
- [Privacy and retention](docs/privacy.md)
- ADRs: [unified Worker](docs/adr/0001-unified-worker-static-assets.md) ·
  [OIDC sessions](docs/adr/0002-google-oidc-sessions.md) ·
  [invitations and draw](docs/adr/0003-invitations-and-draw.md) ·
  [archive with SSE-C](docs/adr/0004-retention-sse-c.md)

## Known limitations

- The Google OIDC exchange is not covered by an automated test (offline tests use
  the dev login). Verify it in staging before production.
- The email Worker contract is defined on this side; confirm the existing
  Workers accept `POST https://email.internal/v1/send`.
- Local R2/Miniflare validates SSE-C usage but is not a substitute for verifying
  the real bucket policy and key handling in staging.
- No Playwright/browser E2E suite is configured; integration tests drive the real
  Worker over HTTP.
- Edge rate limiting/WAF rules are a deployment control, not implemented in the
  Worker.
- Self-service data export/erasure is not implemented; requests are handled
  operationally. See [privacy](docs/privacy.md).
- `wrangler.jsonc` ships with placeholder resource IDs; deployment fails until
  they are replaced.
