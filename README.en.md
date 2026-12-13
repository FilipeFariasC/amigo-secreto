# Amigo Secreto

[Português (Brasil)](README.md)

**Amigo Secreto** is a private gift-exchange organizer similar to Secret Santa. Create an event, invite your group with single-use links, set an acceptance deadline, and draw names only when the organizer chooses. Each participant sees only their own recipient — by default, even the organizer cannot see the full assignment map.

The UI is in Brazilian Portuguese. Technical documentation under `docs/` is in English.

## Features

- Google sign-in (OIDC Authorization Code + PKCE) with server-side sessions.
- Multiple events per organizer.
- Unique, hashed, single-use invitation links. Authentication is required before the link can be used; unauthenticated visitors are redirected to login and returned to the confirmation screen.
- Acceptance deadline per event. Names can only be drawn after it passes.
- Minimum of three accepted participants; organizer can remove participants before the draw.
- Atomic and idempotent draw: one-to-one assignments, no self-assignment, single cycle. It cannot run twice.
- Assignments are private by default. The organizer map is opt-in before the draw and locked afterward.
- Organizer enters local date/time with an IANA timezone; the server stores UTC and viewers see their own timezone.
- Optional invitation email through the environment-specific email Worker; the link is still returned if email delivery fails.
- 90 days after the event starts, data leaves the live app and is archived in R2 with SSE-C (AES-256). After another 90 days the archive object and records are deleted.

## Stack

| Layer    | Choice                                                      |
| -------- | ----------------------------------------------------------- |
| Frontend | Vue 3 + TypeScript + Vite (`src/`)                          |
| API      | Cloudflare Worker with static assets (`worker/`)            |
| Database | Cloudflare D1 (`migrations/`)                               |
| Archive  | Cloudflare R2 with SSE-C AES-256                            |
| Auth     | Google OIDC, opaque session cookie hashed in D1             |
| Email    | Service binding to the per-environment email Worker         |
| Tests    | Vitest: pure unit tests + Workers-runtime integration tests |

## Local development

Prerequisites: Node.js >= 22.19 (Wrangler requirement) and npm.

```bash
npm ci
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run build
npm run dev:worker               # http://localhost:8787 (SPA + API)
```

For frontend HMR, use two terminals:

```bash
npm run dev:worker   # API on :8787
npm run dev          # Vite on :5173, /api proxied to :8787
```

Development sign-in is enabled by `ALLOW_DEV_LOGIN=true` outside production. The login page shows a test-user form; Google credentials are not required.

### Real Google login locally (optional)

1. Create a Google OAuth client (Web application).
2. Add `http://localhost:8787/api/auth/google/callback` as an authorized redirect URI.
3. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.dev.vars`.
4. Keep `APP_ORIGIN=http://localhost:8787` so the callback origin matches.

## Scripts

| Command                                        | Purpose                                                      |
| ---------------------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                                  | Vite dev server (:5173)                                      |
| `npm run dev:worker`                           | Wrangler local runtime (:8787)                               |
| `npm run build`                                | Build the SPA into `dist/`                                   |
| `npm run typecheck`                            | vue-tsc + tsc (app, worker, tests)                           |
| `npm run lint`                                 | ESLint                                                       |
| `npm run format` / `format:check`              | Prettier                                                     |
| `npm run test:unit`                            | Domain unit tests (draw, timezones, tokens, rules, security) |
| `npm run test:worker`                          | Integration tests with local D1/R2                           |
| `npm run check`                                | Format + lint + typecheck + tests + build                    |
| `npm run db:migrate:local`                     | Apply migrations to the local D1 database                    |
| `npm run deploy:staging` / `deploy:production` | Build and deploy (replace placeholders first)                |

All tests run offline. The real Google flow is verified in staging.

## API

The SPA talks to a same-origin JSON API. The session is an `HttpOnly`, `SameSite=Lax` cookie; mutations require a trusted `Origin` and `Content-Type: application/json`. Full contract: [docs/api.md](docs/api.md).

API error messages remain in English; only client-side copy is localized.

## Deployment

1. Create staging/production D1 databases and R2 buckets.
2. Replace IDs and names in `wrangler.jsonc`, including email Worker service names.
3. Set `APP_ORIGIN` per environment and register the exact Google redirect URI.
4. Store secrets with `wrangler secret put`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ARCHIVE_SSEC_KEY` (64 hex characters).
5. Apply migrations, deploy, and smoke-test.

Details: [docs/operations.md](docs/operations.md).

## Documentation

- [Architecture and invariants](docs/architecture.md)
- [HTTP API](docs/api.md)
- [Operations and deployment](docs/operations.md)
- [Privacy and retention](docs/privacy.md)
- ADRs: [unified Worker](docs/adr/0001-unified-worker-static-assets.md) · [OIDC sessions](docs/adr/0002-google-oidc-sessions.md) · [invitations and draw](docs/adr/0003-invitations-and-draw.md) · [SSE-C retention](docs/adr/0004-retention-sse-c.md)

## Known limitations

- The real Google OIDC exchange is not covered by an offline automated test.
- The email Worker contract must be confirmed against the existing Workers.
- WAF/rate-limit rules are configured in Cloudflare, not in the Worker.
- No browser E2E suite is configured.
- Self-service data export/erasure is handled operationally. See [docs/privacy.md](docs/privacy.md).

## License

Mozilla Public License 2.0. See [LICENSE](LICENSE).
