# ADR 0006 — Provider-neutral authentication structure

- Status: accepted
- Date: 2026-12-15

## Context

Only Google OIDC (plus the non-production development login) is implemented.
Future sign-in methods are planned: other social providers such as Facebook and
e-mail one-time PINs delivered through the environment email Worker. They must
not be built now, but the identity and flow boundaries should not be rewritten
when they are.

The current schema keys users by `users.google_sub` (unique, non-null), and
OAuth state rows are implicitly Google-only. Adding a provider later by
changing login lookup would risk mixing provider subjects, making e-mail-based
account merging implicit, and coupling the session layer to Google.

## Decision

1. Add an `auth_identities` table keyed by `(provider, provider_subject)` that
   references `users(id)`. Provider ids are plain non-empty text, not a database
   enum, so future providers need no schema migration.
2. Backfill migration `0002_auth_identities.sql` from existing users:
   `google_sub` values with the legacy `dev:` prefix become provider `dev` with
   the prefix stripped; all other values become provider `google`.
3. Keep `users.google_sub` temporarily as a dual-write compatibility column
   (`google` keeps the subject; other providers write
   `<provider>:<subject>`) for rollback safety. It is no longer the lookup key;
   a later contract migration removes it after old Workers are retired.
4. Add `oauth_states.provider` defaulting to `google`. OAuth state is created
   for a provider and consumed only by the same provider; mismatch deletes the
   state and fails.
5. Introduce provider-neutral boundary types (`LoginProviderId`,
   `VerifiedIdentity`), an `OAuthProvider` adapter contract, per-provider
   adapters (`google`, `dev`), and a shared `signIn` use case that resolves the
   user by identity and creates the session.
6. Never merge accounts by e-mail across providers. Same-e-mail identities from
   different providers produce separate users; any future linking is explicit.
7. Do not add Facebook or e-mail OTP endpoints, UI, configuration keys, or
   email templates. Document their extension contracts in
   [docs/auth.md](../auth.md).

## Consequences

- Existing Google and development routes, `/api/config`, UI, and configuration
  remain unchanged.
- New providers only add an adapter (or OTP adapter contract), provider id,
  route/config/UI wiring, tests, and privacy documentation.
- Rollback to the previous Worker version remains safe because it can still
  read and write `users.google_sub`; migration 0002 is additive (one new table
  plus a defaulted column).
- Legacy `google_sub` dual-write is temporary technical debt and must be removed
  in a later contract migration.
- Tests prove migration backfill, identity uniqueness, repeat login reuse,
  non-merging across providers, legacy-row linking, and provider-bound OAuth
  state.
