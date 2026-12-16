# Cloudflare Access (staging)

Owner: `<access-owner>` (deployment owner: `<deployment-owner>`)

Staging (`https://staging.amigosecreto.filipefariasc.dev`) is protected by a
Cloudflare Access application with Google as the identity provider and an email
allowlist. Production (`https://amigosecreto.filipefariasc.dev`) intentionally
has **no** Access application because invitees are public.

The Worker also verifies the Access JWT on every staging route. This is defense
in depth: if the edge policy is bypassed or misconfigured, the Worker fails
closed. See [ADR 0005](../adr/0005-cloudflare-access-staging.md).

## Prerequisites

- Zero Trust access to the Cloudflare account and the `filipefariasc.dev` zone.
- Cloudflare Access team domain: `filipefariasc.cloudflareaccess.com`.
- A Google OAuth client dedicated to Cloudflare Access in the
  `amigo-secreto-staging` Google Cloud project (separate from the app's OIDC
  client).
- Staging Worker config already has `workers_dev: false`,
  `preview_urls: false`, and `assets.run_worker_first: true`.
- Real reviewer email addresses for the allowlist. Keep them in Cloudflare; use
  placeholders such as `<staging-reviewer-email>` in issues, docs, and commits.

## 1. Configure Google as the Access identity provider

1. In Zero Trust → Settings → Authentication → Login methods, add **Google**.
2. Copy the callback URL shown by Cloudflare:
   `https://filipefariasc.cloudflareaccess.com/cdn-cgi/access/callback`.
3. In the `amigo-secreto-staging` Google Cloud project, create an OAuth client
   of type **Web application** with that exact authorized redirect URI.
4. Paste the client ID and secret into the Cloudflare Google IdP configuration
   and save. Do not store them in this repository or CI.
5. Expected result: Cloudflare shows Google as an active login method for the
   team.

## 2. Create the Access application

1. Zero Trust → Access → Applications → Add an application → **Self-hosted**.
2. Application name: `Amigo Secreto staging`.
3. Session duration: **6 hours**. This matches the staging app session
   (`SESSION_TTL_HOURS: "6"` in `wrangler.jsonc`).
4. Application domain: `staging.amigosecreto.filipefariasc.dev` (whole host;
   do not add a path restriction that leaves other paths unprotected).
5. Identity provider: Google.
6. Add one **Allow** policy with an `Emails` include rule listing the staging
   reviewers (placeholders in docs: `<staging-reviewer-email>`). Do not add
   `Everyone`, `Bypass`, or service-token policies.
7. Save the application.
8. Confirm there is no Access application for `amigosecreto.filipefariasc.dev`
   (production must remain public).

Expected result: unauthenticated browser requests to the staging hostname are
redirected to the Access login page and only allowlisted Google accounts can
continue.

## 3. Put the AUD tag in the Worker config

1. Open the Access application → Overview → copy the **Application Audience
   (AUD) Tag**.
2. Replace the placeholder in `wrangler.jsonc` under `env.staging.vars`:

   ```jsonc
   "ACCESS_AUD": "<staging-access-aud-tag>"
   ```

   The AUD tag is an identifier, not a secret, but do not paste it into public
   issues or chat.

3. Keep `ACCESS_TEAM_DOMAIN` as `filipefariasc.cloudflareaccess.com` (hostname
   only, no `https://`). `ACCESS_REQUIRED` stays `true` for staging and `false`
   for production.
4. While `ACCESS_AUD` still contains `REPLACE_WITH_STAGING_ACCESS_AUD`, the
   Worker returns `403 access_denied` for every staging route and logs
   `access_config_aud_missing`. This is intentional fail-closed behavior.

## 4. Worker verification behavior

The Worker (`worker/auth/access.ts`) runs before routing, assets, and API
handlers:

- Header checked: `Cf-Access-Jwt-Assertion`.
- Algorithm: `RS256` only.
- Keys: `https://<ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs`, cached for one
  hour. An unknown `kid` triggers one forced refresh, rate-limited by a
  60-second cooldown; concurrent refreshes are coalesced.
- Claims checked: `iss` equals `https://<ACCESS_TEAM_DOMAIN>`; `aud` contains
  `ACCESS_AUD`; `exp`, `iat`, and `nbf` with 60 seconds of clock skew.
- Failures return `403` with problem code `access_denied` and
  `Cache-Control: no-store`. The response body is generic; the token is never
  included.
- A structured warning is logged:
  `{"level":"warn","event":"access_denied","reason":"<reason>"}`. Reasons
  include `access_jwt_missing`, `access_config_aud_missing`,
  `access_config_team_domain_invalid`, `malformed_token`,
  `unsupported_algorithm`, `key_not_found`, `invalid_signature`,
  `invalid_issuer`, `invalid_audience`, `token_expired`,
  `token_issued_in_future`, `token_not_yet_valid`, `jwks_unavailable`, and
  `invalid_jwks`. Tokens and emails are never logged.

Local development and production never set `ACCESS_REQUIRED=true`; production
sets it to `false` explicitly.

## 5. Deployment and verification

Order: configure Access → replace the AUD placeholder → deploy staging.

```bash
npm run check
npm run deploy:staging
```

Expected result: build and deploy succeed. Then verify:

1. `curl -sI https://staging.amigosecreto.filipefariasc.dev/` returns a `302`
   to the Cloudflare Access login (edge blocks before the Worker).
2. In a browser, sign in with an allowlisted Google account that is also a
   Google test user in `amigo-secreto-staging`; the app loads and Google login
   completes.
3. In a private window, try a Google account that is **not** on the allowlist;
   Access denies it.
4. DevTools: staging session cookie `amigo_secreto_session` has
   `Max-Age=21600` (6 hours, matching the Access session).
5. `curl -sI https://amigo-secreto-staging.<account-subdomain>.workers.dev/`
   should fail (no public Worker hostname). Preview URLs are disabled.
6. Worker logs show no `access_denied` warnings during successful staging use.
7. Optional defense-in-depth check: unit/worker tests cover missing tokens,
   placeholders, invalid issuers/audiences, signatures, expiry, and key refresh:

   ```bash
   npm run test:unit -- tests/unit/access.test.ts
   npm run test:worker -- tests/worker/access.test.ts
   ```

## 6. Allowlist changes

Add/remove reviewers in the Access application policy only. No Worker deploy is
needed. Staging users must exist in both places:

- Cloudflare Access allowlist (edge admission).
- Google Cloud `amigo-secreto-staging` OAuth consent screen test users (Google
  sign-in admission).

Revoke a reviewer by removing them from both lists. Remove stale entries during
each staging access review.

## 7. Monitoring

- Alert on repeated `access_denied` events in staging; a spike after a deploy
  usually means an AUD/team-domain mismatch.
- Log only event names and reason codes. Do not enable logging of
  `Cf-Access-Jwt-Assertion` headers or full request headers.
- Cloudflare Zero Trust retains its own authentication and audit logs according
  to the account's settings; restrict dashboard access and review retention.

## 8. Rollback

**Fix Access edge misconfiguration:** restore the application domain, policy,
or IdP in Cloudflare. The Worker remains fail-closed; no code deploy is needed
when the Access application is fixed.

**AUD rotation/recreation:** if the Access application is recreated and a new
AUD tag is issued, update `ACCESS_AUD` in `wrangler.jsonc` and deploy staging
immediately. Until both match, staging returns `403 access_denied`. This only
affects staging.

**Deactivate Access on staging (not recommended):** only with explicit owner
approval after confirming staging holds no production data and no public
preview exists:

1. Delete/disable the Access application for staging in Cloudflare.
2. Set `ACCESS_REQUIRED: "false"` in `wrangler.jsonc` staging vars and deploy
   staging.
3. Restore Access and `ACCESS_REQUIRED: "true"` as soon as the reason is
   resolved.

Never deactivate staging Access as a way to debug a 403 before checking the
logged reason; fix the mismatch instead.
