# ADR 0002 — Google OIDC with server-side opaque sessions

- Status: accepted
- Date: 2026-12-13
- Identity storage extended by [ADR 0006](0006-provider-neutral-auth.md)
  (`auth_identities` keyed by provider + subject; Google remains the first
  implemented provider).

## Context

Users sign in with Google. The app needs a stable identity, a private session,
and no OAuth tokens exposed to JavaScript. The MVP has no API consumed by
third-party clients.

## Decision

- Authorization Code + PKCE, `state` and `nonce` stored server-side (hashed
  state, hashed/opaque identifiers, 10-minute expiry).
- Validate the ID token signature against Google JWKS and check `iss`, `aud`,
  `exp`, `iat`, `nbf`, `azp`, `nonce`, verified email, and `sub`.
- Use `sub` as the identity key; email/name/photo are mutable profile fields.
- Issue a random 32-byte session token in an `HttpOnly`, `SameSite=Lax` cookie.
  Store only its SHA-256 hash in D1 with a 30-day expiry.
- CSRF: same-site cookie + `Origin` allowlist + JSON-only mutations.
- Dev login is an explicit, non-production-only adapter for offline work.

## Consequences

- No access/refresh tokens in the browser; logout is a server-side delete.
- Session validation costs one indexed D1 read per request.
- Google JWKS/discovery are cached in-isolate for one hour; unknown `kid`
  triggers a refresh.
- The real Google exchange is not part of the offline automated suite; it must
  be verified in staging.

## Alternatives

- SPA + implicit/PKCE tokens in browser storage: rejected (token theft, XSS
  blast radius, no clean revocation).
- Third-party auth SaaS: extra dependency and cost for a small app.
