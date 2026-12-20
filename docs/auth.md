# Authentication architecture

Owner: `<auth-owner>`

This document describes how sign-in works today and the extension points for
future login methods. Only **Google OIDC** and the non-production **development
login** are implemented. Facebook login, e-mail one-time PINs, and account
linking are documented extension contracts, not working features.

## Current providers

| Provider id | Status             | Adapter                 | Notes                                                                   |
| ----------- | ------------------ | ----------------------- | ----------------------------------------------------------------------- |
| `google`    | Implemented        | `worker/auth/google.ts` | OIDC Authorization Code + PKCE, ID-token verification, no token storage |
| `dev`       | Local/test only    | `worker/auth/dev.ts`    | Requires `ALLOW_DEV_LOGIN=true` and `APP_ENV != production`             |
| `facebook`  | Future — not built | —                       | Reserved extension point only; no routes, config, or UI                 |
| `email_otp` | Future — not built | —                       | Reserved extension point only; no routes, config, templates, or UI      |

`GET /api/config` exposes only `googleLoginEnabled` and `devLoginEnabled`, and
the login page renders only Google and development sign-in. Adding a provider is
a deliberate feature change, not configuration.

## Provider-neutral flow

```mermaid
flowchart LR
  R[Auth handler] --> A[Provider adapter]
  A -->|verify external credential| I[VerifiedIdentity]
  I --> L[signIn use case]
  L --> U[upsertUser by auth identity]
  L --> S[createSession]
  U --> D[(D1 users + auth_identities)]
  S --> C[HttpOnly session cookie]
```

Boundary modules:

- `worker/domain/identity.ts` — `LoginProviderId`, `VerifiedIdentity`, and the
  boundary check `assertVerifiedIdentity`. Claim validation stays in adapters;
  the rest of the application only sees the plain identity shape.
- `worker/auth/oauth.ts` — `OAuthProvider` contract for redirect-based providers
  (`id`, `isConfigured`, `buildAuthorizationUrl`, `completeCallback`). Starting
  a flow returns `{ authorizationUrl, browserBinding }`; a callback returns
  `{ identity, returnTo }` and must present the binding.
- `worker/auth/oauth-state.ts` — creates and consumes the hashed, single-use,
  provider-bound `state` row (`createOAuthState`, `consumeOAuthState`). Only the
  state and browser-binding hashes are stored. A state issued for one provider
  is rejected and deleted if presented to another; a callback with a missing or
  mismatched browser binding is rejected without consuming the row.
- `worker/auth/login.ts` — shared `signIn(env, identity)` use case: validate the
  identity, upsert the user by `(provider, provider_subject)`, and issue an
  opaque session. Every current and future login method must use it.

Provider tokens, authorization codes, PKCE verifiers, and ID tokens stay inside
the adapter and never reach the session layer or the browser after callback.

## Identity data model

`auth_identities` (migration `0002_auth_identities.sql`):

- primary key `(provider, provider_subject)`;
- `user_id` references `users(id)`;
- `created_at` / `updated_at` timestamps;
- non-empty text checks only — provider ids are **not** a database enum, so
  adding a provider does not require a schema migration.

An account may own several identities over time (for example a future explicit
link between Google and Facebook). Login lookup uses only the identity pair,
never e-mail.

`users.google_sub` is retained as a **dual-write compatibility column** during
the expand/contract rollout:

- Google identities store the Google `sub` unchanged.
- Non-Google providers store `<provider>:<subject>` (for example
  `dev:person@example.com`), matching rows created before migration 0002.

Once no older Worker version serves traffic, a later migration may remove the
legacy lookup and dual-write path and finally drop `users.google_sub`. Until
then, both columns are populated on user creation and updated only through the
identity path.

`oauth_states.provider` stores the provider id that created the flow. Existing
and legacy inserts default to `google`; callbacks require an exact provider
match.

## Rules that must not regress

1. **No automatic account merging by e-mail.** Two identities with the same
   e-mail but different providers create separate users. Automatic linking by
   e-mail is an account-takeover risk when a provider does not prove e-mail
   ownership. Linking must be an explicit, authenticated future flow.
2. **Identity key is `(provider, subject)`.** E-mail, name, and photo are mutable
   profile attributes refreshed on each sign-in.
3. **Session issuance is provider-neutral.** One opaque random cookie token,
   stored hashed in D1, `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS. TTL is
   `SESSION_TTL_HOURS` when set (staging: 6 hours), otherwise
   `SESSION_TTL_DAYS` (default 30 days). Never issue a session directly from an
   adapter.
4. **State is provider-bound, browser-bound, and single-use.** It is consumed
   before code exchange, even on mismatch, and expires after 10 minutes. The
   callback must also present the short-lived HttpOnly binding cookie set when
   the flow started; a missing or mismatched binding is rejected without
   consuming the state (login CSRF defense).
5. **Production never enables dev login.** `isDevLoginEnabled` requires
   `ALLOW_DEV_LOGIN=true` and `APP_ENV != production`.

## Adding a future provider

### Facebook OAuth (future)

1. Add `'facebook'` to `LoginProviderId`.
2. Implement `worker/auth/facebook.ts` with the `OAuthProvider` contract:
   authorization redirect, callback code/state exchange, server-side validation
   of the returned identity (app-scoped or stable provider subject, verified
   e-mail, name, photo URL). Do not trust client-supplied profile fields and do
   not store provider access tokens.
3. Add its env vars/secrets to `worker/env.ts`, `.dev.vars.example`, and
   `wrangler.jsonc`, plus the route handlers in `worker/auth/handlers.ts`. Keep
   the existing Google and dev routes unchanged.
4. Extend `/api/config` with its own explicit flag, add the button in
   `src/views/LoginView.vue`, and add English server errors.
5. Write policy text for the new processing (e.g. Facebook data and transfers)
   in the public privacy policy and `docs/privacy.md` before enabling it, and
   review whether a DPIA is required.
6. Add unit/Worker tests mirroring the Google boundary tests: identity mapping,
   state provider mismatch, missing config, and repeated login reuse.

### E-mail one-time PIN (future)

E-mail OTP is not a redirect OAuth flow, so it does not implement
`OAuthProvider`. It should use a separate adapter contract (request PIN / verify
PIN) that produces the same `VerifiedIdentity` (`provider: 'email_otp'`,
normalized e-mail as subject) and hands it to `signIn`.

Constraints for that future work:

- Deliver PIN e-mails only through the environment FMail Worker via the `EMAIL`
  Service Binding RPC method `sendEmail` (`fmail-staging` /
  `fmail-production`), using a dedicated idempotency-key prefix such as
  `email-otp:`. Current invitation and assignment emails send direct branded
  HTML `SendEmailRequest` content (no stored template); the future OTP body
  should be built the same way with escaped values or use a separate stored
  template added deliberately.
- Store only hashed PINs with short expiry (for example 10 minutes), enforce
  single use, attempt limits, and rate limits per e-mail/address and IP, and
  avoid account enumeration in responses.
- Never log PIN codes or e-mail addresses; keep message content out of logs and
  never include codes in URLs or subjects.
- Add provider-specific config flags, routes, UI, tests, and privacy text. No
  endpoints, configuration keys, templates, or UI are present until then.

### Account linking (future)

Linking identities to one user requires an explicit signed-in flow that proves
control of both identities, records the new `auth_identities` row, and never
merges accounts automatically based on matching e-mail. Not implemented.

## Verification

- `tests/unit/identity.test.ts` — identity boundary validation and dev mapping.
- `tests/unit/migrations.test.ts` — migration 0002 backfill, unique identity
  key, foreign key, non-empty check, `oauth_states.provider` default.
- `tests/worker/auth-identities.test.ts` — dev identity row plus legacy
  `google_sub`, repeat login reuse, Google profile refresh, same-e-mail
  different-provider separation, legacy-row linking, provider-bound state
  consumption, browser-binding mismatch, and expiry.
- `tests/worker/auth.test.ts` — existing auth routes, session TTL behavior,
  logout, and rejection of a callback without the browser binding cookie.
- `tests/worker/rate-limit.test.ts` — fixed-window counters and 429 responses
  for IP- and user-scoped limits.
