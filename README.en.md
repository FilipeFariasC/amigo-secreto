# Amigo Secreto

[Português (Brasil)](README.md)

**Amigo Secreto** is a private gift-exchange organizer similar to Secret Santa. Create an event, invite your group with single-use links, set an acceptance deadline, and draw names only when the organizer chooses. Each participant sees only their own recipient — by default, even the organizer cannot see the full assignment map.

The UI is in Brazilian Portuguese. Technical documentation under `docs/` is in English.

## Features

- Google sign-in (OIDC Authorization Code + PKCE) with server-side sessions. Identity storage is provider-neutral (`auth_identities`), ready for future social logins and e-mail one-time PINs — only Google and development login are implemented.
- **Editorial calm** visual identity with the project-supplied pixel-art logo, self-hosted Atkinson Hyperlegible Next, a paper canvas, ink, and one vermilion action; a public landing page `/` with short HTTP caching, public `/privacy` and `/terms` pages, and the rest of the app private after sign-in.
- Multiple events per organizer.
- Unique, hashed, single-use invitation links, plus one reusable open link per event until the deadline. Authentication is required before the link can be used; unauthenticated visitors are redirected to login and returned to the confirmation screen.
- WhatsApp sharing for active invitations: the organizer opens WhatsApp with a prefilled message (event title and deadline, organizer name, and invite link). The action runs in the browser with no server-side send and collects no phone numbers.
- Acceptance deadline per event. With at least four participants, the organizer can draw before it passes; drawing closes the pending invitations that existed then.
- Optional BRL gift spending range set by the organizer and locked after the draw, plus one plain-text wishlist hint per participant: your own is always visible to you, and the organizer chooses whether the group sees the others.
- Minimum of four participants (including the organizer) to draw; removals and exits are not blocked by the minimum.
- Atomic and idempotent draw: one-to-one assignments, no self-assignment, single cycle. The result is visible on the event page as soon as names are drawn.
- Draw confirmation: after membership changes the organizer can redraw or repair the names; only confirming freezes the event and releases the result emails. After confirmation only wishlists and cancellation stay editable.
- While the draw awaits confirmation, the organizer can still create personal invitations; they expire at the event start and a join leaves the draw pending a redraw or repair.
- Sealed-envelope reveal: the recipient name and latest hint appear only after “Abrir meu amigo secreto”, respecting `prefers-reduced-motion`.
- After the organizer confirms the draw, each participant receives a branded HTML FMail RPC email naming only their own assigned recipient; the organizer sees delivery counts and can verify/resend pending or failed emails after a confirmation prompt.
- Visual-only “Quem começa a presentear?” picker: randomly chooses the first gifter locally among accepted participants without saving to the database.
- Assignments are private by default. The organizer map is opt-in before the draw and locked afterward.
- Organizers can cancel an event: content becomes read-only, active invitations stop working, and the dashboard filters events by situation (active, cancelled, past) and by role (organizer or participant).
- Organizer enters local date/time with an IANA timezone; the server stores UTC and viewers see their own timezone.
- The organizer can reschedule a collecting event: event start, acceptance deadline, and timezone. Pending invitations follow the new deadline (including links that had expired by time, which become usable again); consumed and revoked links never change. No email is sent.
- Optional invitation email through the environment-specific email Worker; the link is still returned if email delivery fails or is disabled.
- 90 days after the event starts, data leaves the live app and is archived in R2 with SSE-C (AES-256). After another 90 days the archive object and records are deleted.

## Stack

| Layer    | Choice                                                           |
| -------- | ---------------------------------------------------------------- |
| Frontend | Vue 3 + TypeScript + Vite (`src/`)                               |
| API      | Cloudflare Worker with static assets (`worker/`)                 |
| Database | Cloudflare D1 (`migrations/`)                                    |
| Archive  | Cloudflare R2 with SSE-C AES-256                                 |
| Auth     | Google OIDC, opaque session cookie hashed in D1                  |
| Email    | Service binding to the per-environment email Worker              |
| Brand    | CSS tokens, self-hosted Fraunces, static SVGs in `public/brand/` |
| Tests    | Vitest: pure unit tests + Workers-runtime integration tests      |

## Local development

Prerequisites: Node.js >= 22.19 (Wrangler requirement) and npm.

```bash
npm ci
cp wrangler.jsonc.example wrangler.jsonc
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

`npm run dev:worker` also starts a local FMail stub (`dev/fmail-stub`, used only by `env.development`). With a non-empty `EMAIL_FROM` in `.dev.vars`, invitation emails are captured in memory (nothing is sent) and can be previewed at `http://localhost:8787/api/dev/email-previews`; each capture URL is also printed in the terminal. Leave `EMAIL_FROM` empty to test the disabled/link-only state. The stub and preview route are never deployed to staging or production.

### Real Google login locally (optional)

1. Create a Google OAuth client (Web application).
2. Add `http://localhost:8787/api/auth/google/callback` as an authorized redirect URI.
3. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.dev.vars`.
4. Keep `APP_ORIGIN=http://localhost:8787` so the callback origin matches.

## Scripts

| Command                                        | Purpose                                                       |
| ---------------------------------------------- | ------------------------------------------------------------- |
| `npm run dev`                                  | Vite dev server (:5173)                                       |
| `npm run dev:worker`                           | Wrangler local runtime (:8787) with SPA, API, and email stub  |
| `npm run build`                                | Build the SPA into `dist/`                                    |
| `npm run typecheck`                            | vue-tsc + tsc (app, worker, tests)                            |
| `npm run lint`                                 | ESLint                                                        |
| `npm run format` / `format:check`              | Prettier                                                      |
| `npm run test:unit`                            | Domain unit tests (draw, timezones, tokens, rules, security)  |
| `npm run test:worker`                          | Integration tests with local D1/R2                            |
| `npm run check`                                | Format + lint + typecheck + tests + build                     |
| `npm run db:migrate:local`                     | Apply migrations to the local D1 database                     |
| `npm run deploy:staging` / `deploy:production` | Build and deploy (replace placeholders first)                 |
| GitLab pipeline                                | `staging` deploys staging; `main` deploys production manually |

All tests run offline. The real Google flow is verified in staging.

## API

The SPA talks to a same-origin JSON API. The session is an `HttpOnly`, `SameSite=Lax` cookie; mutations require a trusted `Origin` and `Content-Type: application/json`. Full contract: [docs/api.md](docs/api.md).

API error messages remain in English; only client-side copy is localized.

## Deployment

| Environment | Hostname                                         | Access                                                                   |
| ----------- | ------------------------------------------------ | ------------------------------------------------------------------------ |
| Production  | `https://amigosecreto.filipefariasc.dev`         | Public for invitees; no Cloudflare Access                                |
| Staging     | `https://amigosecreto-staging.filipefariasc.dev` | Cloudflare Access (Google login + allowlist) and Worker JWT verification |
| Local       | `http://localhost:8787`                          | Local development login                                                  |

1. Create Google Cloud projects `amigo-secreto-staging` (testing consent screen) and `amigo-secreto-production` (published), with separate OAuth clients and exact redirect URIs.
2. Create staging/production D1 databases and R2 buckets, and replace IDs and names in `wrangler.jsonc`, including email Worker service names (`fmail-staging`/`fmail-production`).
3. Configure Cloudflare Access with Google and an allowlist for staging, replace the `ACCESS_AUD` placeholder, and keep `ACCESS_REQUIRED=true`; production stays public (`ACCESS_REQUIRED=false`).
4. Store secrets with `wrangler secret put`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ARCHIVE_SSEC_KEY` (64 hex characters).
5. Push to `staging` (the pipeline applies migrations and deploys), smoke-test, and only then run the manual production job on `main`.

`workers_dev` and `preview_urls` are disabled; only custom-domain routes respond. The staging app session expires after 6 hours (`SESSION_TTL_HOURS=6`), matching the Access session.

Detailed guides: [docs/deploy/README.md](docs/deploy/README.md) · [GitLab CI/CD](docs/deploy/gitlab-ci.md) · [Google OAuth](docs/deploy/google-oauth.md) · [Cloudflare Access](docs/deploy/cloudflare-access.md) · [Infrastructure](docs/deploy/infrastructure.md) · [Runbook](docs/deploy/runbook.md) · [Checklists](docs/deploy/checklists.md) · [Operations](docs/operations.md).

## Documentation

- [Architecture and invariants](docs/architecture.md)
- [Brand identity](docs/brand.md)
- [Structured brand specification](brand/README.md) (provisional; tokens, assets, voice, and inspiration)
- [Authentication and provider extension](docs/auth.md)
- [HTTP API](docs/api.md)
- [Operations and deployment](docs/operations.md)
- [Deployment guide](docs/deploy/README.md)
- [Privacy and retention](docs/privacy.md)
- ADRs: [unified Worker](docs/adr/0001-unified-worker-static-assets.md) · [OIDC sessions](docs/adr/0002-google-oidc-sessions.md) · [invitations and draw](docs/adr/0003-invitations-and-draw.md) · [SSE-C retention](docs/adr/0004-retention-sse-c.md) · [Cloudflare Access on staging](docs/adr/0005-cloudflare-access-staging.md) · [provider-neutral auth](docs/adr/0006-provider-neutral-auth.md) · [gift rules and wishlists](docs/adr/0007-gift-rules-and-wishlists.md) · [assignment emails via FMail RPC](docs/adr/0008-assignment-email-deliveries.md) · [open links and email resend](docs/adr/0009-open-invites-and-email-resend.md) · [link rotation](docs/adr/0010-invitation-link-rotation.md) · [brand specification](docs/adr/0011-brand-specification-package.md) · [R4 as the default identity](docs/adr/0012-editorial-calm-r4-default.md) · [opt-in group hints](docs/adr/0014-group-hints-opt-in.md) · [event cancellation](docs/adr/0015-event-cancellation.md) · [event rescheduling](docs/adr/0017-event-reschedule.md) · [draw confirmation](docs/adr/0018-event-confirmation.md)

## Known limitations

- The real Google OIDC and Cloudflare Access flows are only verified in staging; offline tests cover JWT verification with test keys.
- Facebook login and e-mail one-time PINs are not supported yet; only the extension contracts documented in [docs/auth.md](docs/auth.md) exist.
- The `/privacy` and `/terms` copy is a product draft, not legal advice.
- Gift budgets support BRL only; wishlists are plain text (no images, links, or previews).
- Real email delivery, FMail RPC allowlisting, and quota limits must be confirmed in staging; tests use a fake FMail binding. `EMAIL_FROM` must match FMail `ALLOWED_SENDERS`.
- WAF/rate-limit rules are configured in Cloudflare, not in the Worker.
- No browser E2E suite is configured.
- Self-service data export/erasure is handled operationally. See [docs/privacy.md](docs/privacy.md).

## License

Mozilla Public License 2.0. See [LICENSE](LICENSE).
