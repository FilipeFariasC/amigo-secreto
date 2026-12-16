# ADR 0005 — Cloudflare Access in front of staging, with Worker JWT verification

- Status: accepted
- Date: 2026-12-15

## Context

Production (`https://amigosecreto.filipefariasc.dev`) is public-facing because
invitees must open invitation links with only a Google account. Staging
(`https://staging.amigosecreto.filipefariasc.dev`) is the real edge test path
for Google OAuth, Cloudflare Access, and Cloudflare behavior; it must not be
publicly reachable or indexed.

Two gaps needed explicit decisions:

1. Static assets are normally served by the assets binding without invoking
   the Worker, so a Worker-only Access check would not protect the SPA shell.
2. The Cloudflare Access session lifetime is configured independently from the
   application session.

## Decision

- Production has no Cloudflare Access application and sets
  `ACCESS_REQUIRED=false`.
- Staging is behind a Cloudflare Access application with Google as the identity
  provider, an email allowlist policy, and a 6-hour Access session.
  `workers_dev` and `preview_urls` are disabled; only custom-domain routes
  exist.
- Staging sets `assets.run_worker_first: true` so the Worker handles every
  route, not only `/api/*`.
- The Worker verifies `Cf-Access-Jwt-Assertion` before serving any route
  (static assets or API):
  - RS256 only, using the team JWKS at
    `https://<team-domain>/cdn-cgi/access/certs`, cached for one hour.
  - An unknown `kid` triggers one forced JWKS refresh, rate-limited by a
    60-second cooldown; concurrent refreshes are coalesced.
  - Validates `iss` (`https://<team-domain>`), `aud` contains `ACCESS_AUD`,
    and `exp`, `iat`, `nbf` with 60 seconds of clock skew.
  - Missing/placeholder configuration, missing header, invalid token, or JWKS
    failure returns `403` with problem code `access_denied` (fail closed). A
    stable reason code is logged; the token is never logged or returned.
- Staging sets `SESSION_TTL_HOURS=6` so the app session matches the Access
  session. Production keeps the 30-day default (`SESSION_TTL_DAYS`).
- The staging `ACCESS_AUD` is a non-secret var in `wrangler.jsonc`. The
  repository ships a `REPLACE_WITH_STAGING_ACCESS_AUD` placeholder that fails
  closed until replaced at deploy time. Allowlist identities live only in
  Cloudflare; no real emails are committed.

## Consequences

- A bypassed or misconfigured Access edge policy still cannot serve staging
  content.
- Staging static requests invoke the Worker, adding a small invocation cost on
  staging only. Production static assets keep edge-only delivery.
- Offline tests use an injected key source and a test-only RSA key pair; the
  real Access edge flow is verified in staging.
- Adding or removing staging reviewers requires changing the Access policy, not
  a deployment.
- Rotating/recreating the Access application changes the AUD; `wrangler.jsonc`
  must be updated and redeployed. Mismatches fail closed.
- Local development and production are unaffected; `ACCESS_REQUIRED` defaults
  to disabled.
