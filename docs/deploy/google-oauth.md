# Google OAuth setup

Owner: `<google-cloud-owner>` (deployment owner: `<deployment-owner>`)

Amigo Secreto signs users in with Google using OpenID Connect (Authorization
Code + PKCE). Each environment has its own Google Cloud project and its own
OAuth client; never reuse a client or secret between environments.

| Environment | Google Cloud project       | Publishing state | OAuth redirect URI                                                        |
| ----------- | -------------------------- | ---------------- | ------------------------------------------------------------------------- |
| Staging     | `amigo-secreto-staging`    | Testing          | `https://amigosecreto-staging.filipefariasc.dev/api/auth/google/callback` |
| Production  | `amigo-secreto-production` | Published        | `https://amigosecreto.filipefariasc.dev/api/auth/google/callback`         |
| Local       | optional local client      | Testing          | `http://localhost:8787/api/auth/google/callback`                          |

## Prerequisites

- Access to Google Cloud Console for both projects.
- Cloudflare Access Google identity provider configured separately for staging
  (see [cloudflare-access.md](cloudflare-access.md)). Access uses its own OAuth
  client and redirect URI; do not reuse the application client.
- `npx wrangler login` with access to both Workers environments.

## 1. Configure the OAuth consent screen

For each project:

1. Configure the Google Auth Platform / OAuth consent screen as **External**.
2. Add the scopes `openid`, `email`, and `profile` (all non-sensitive).
3. Set the support contact and developer contact to a monitored team address
   (kept in Google Cloud, not in this repository).
4. Publishing state:
   - `amigo-secreto-production`: **Published** so any invitee with a Google
     account can sign in.
   - `amigo-secreto-staging`: **Testing**. Add every staging reviewer as a test
     user using placeholder `<staging-tester-email>` in documentation. The real
     addresses live only in Google Cloud and Cloudflare Access.
5. Review Google's verification requirements in the console before publishing;
   do not assume publishing removes all warnings without checking.

## 2. Create the web OAuth client

For each project, create an OAuth client ID of type **Web application**:

- Name: `amigo-secreto-<environment>-web`
- Authorized redirect URI: the exact URI from the table above. No wildcard, no
  trailing slash, no `http` for deployed environments.
- No client secret in the repository, CI variables, or documentation.

Expected result: Google issues a client ID and client secret for that
environment.

## 3. Store the application credentials

Store the credentials as Worker secrets for each environment:

```bash
npx wrangler secret put GOOGLE_CLIENT_ID --env staging
npx wrangler secret put GOOGLE_CLIENT_SECRET --env staging

npx wrangler secret put GOOGLE_CLIENT_ID --env production
npx wrangler secret put GOOGLE_CLIENT_SECRET --env production
```

Wrangler prompts for each value; do not pass secrets as command arguments.
Secrets are available to the deployed Worker after the next deploy.

For optional local Google login, put the local client values in `.dev.vars`
(never commit it); see `.dev.vars.example`.

## 4. Verify

Prerequisites: the Worker is deployed for the environment, `APP_ORIGIN` in
`wrangler.jsonc` matches the redirect URI origin, and the D1 migrations are
applied.

1. Open `/login` and choose Google.
2. Google shows the consent screen for the correct project; sign in as an
   allowed user (staging: also a Google test user and on the Access allowlist).
3. Google redirects to `/api/auth/google/callback`; the Worker sets the
   `amigo_secreto_session` cookie and returns to the requested page.
4. `GET /api/me` returns the signed-in user.
5. `GET /api/config` reports `googleLoginEnabled: true`.
6. Staging only: confirm an account not on the Access allowlist is stopped by
   Cloudflare Access before reaching the Worker, and an allowed account that is
   not a Google test user is rejected by Google in testing mode.

Expected result: no `redirect_uri_mismatch`, no `invalid_client`, and no
`access_denied` from the Worker (`access_denied` in Worker logs means Cloudflare
Access verification failed; see [cloudflare-access.md](cloudflare-access.md)).

## Rollback and rotation

**Disable Google login without a deploy:**

```bash
npx wrangler secret delete GOOGLE_CLIENT_ID --env <environment>
npx wrangler secret delete GOOGLE_CLIENT_SECRET --env <environment>
```

Expected result: `GET /api/config` reports `googleLoginEnabled: false` and
`GET /api/auth/google/start` returns `503 google_not_configured`. Existing
sessions remain valid until their TTL expires or the user logs out.

**Rotate a leaked client secret:**

1. In Google Cloud, rotate/add a new client secret for the same client (or
   create a replacement client with the same redirect URI).
2. Update `GOOGLE_CLIENT_SECRET` with `wrangler secret put` (or update both
   values for a replacement client).
3. Verify a fresh login in that environment.
4. Revoke/delete the old secret or client in Google Cloud.

**Rollback to a previous client:** restore the previous client credentials in
the Worker secret, verify login, and remove the temporary client from Google
Cloud. Do not leave unused OAuth clients enabled.

## Troubleshooting

| Symptom                          | Likely cause                                                   | Action                                                             |
| -------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `redirect_uri_mismatch`          | Redirect URI differs from Google client configuration          | Compare exact URI and `APP_ORIGIN`; update Google client or config |
| `invalid_client`                 | Wrong/deleted client ID or secret                              | Re-check `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for the env |
| Account blocked in staging       | Not a Google test user, or not on the Access allowlist         | Add to both Google testing users and Cloudflare Access policy      |
| `google_denied` on callback      | User cancelled consent or Google refused the request           | Retry; check consent screen publishing state and scopes            |
| Login works but `/api/me` is 401 | Origin mismatch prevented cookie use, or callback host differs | Use the exact environment hostname; check `APP_ORIGIN`             |
