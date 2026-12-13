# Operations and deployment

## Environments

| Setting           | Local (`wrangler dev`)  | Staging                         | Production                         |
| ----------------- | ----------------------- | ------------------------------- | ---------------------------------- |
| Worker            | `amigo-secreto`         | `amigo-secreto-staging`         | `amigo-secreto-production`         |
| D1                | local SQLite state      | `amigo-secreto-staging`         | `amigo-secreto-production`         |
| R2                | local bucket            | `amigo-secreto-archive-staging` | `amigo-secreto-archive-production` |
| Email             | no binding (link only)  | staging email Worker            | production email Worker            |
| `APP_ORIGIN`      | `http://localhost:8787` | staging URL                     | production URL                     |
| `ARCHIVE_ENABLED` | `false`                 | `false`                         | `true`                             |
| Cron              | none                    | none                            | daily 03:17 UTC                    |
| Google client     | optional                | separate client                 | separate client                    |

Never share D1 databases, R2 buckets, Google clients, SSE-C keys, or email
credentials between environments.

## 1. Cloudflare resources

```bash
npx wrangler d1 create amigo-secreto-staging
npx wrangler d1 create amigo-secreto-production
npx wrangler r2 bucket create amigo-secreto-archive-staging
npx wrangler r2 bucket create amigo-secreto-archive-production
```

Copy each `database_id` into `wrangler.jsonc` under the matching environment.
The repository ships all-zero placeholder UUIDs on purpose: deployment fails
until real IDs are supplied.

### Email Worker bindings

`services[].service` takes the **Worker script name**, not the numeric Worker
ID. Resolve the name from the Worker ID in the dashboard (Workers & Pages →
select the Worker → its name), then update:

```jsonc
"services": [{ "binding": "EMAIL", "service": "<staging-email-worker-name>" }]
```

Repeat for production. Keep one email Worker per environment; the main Worker
only ever sees the binding.

## 2. Secrets

```bash
# once per environment
npx wrangler secret put GOOGLE_CLIENT_ID --env staging
npx wrangler secret put GOOGLE_CLIENT_SECRET --env staging
npx wrangler secret put ARCHIVE_SSEC_KEY --env staging

# generate the SSE-C key: 64 hexadecimal characters (32 bytes)
openssl rand -hex 32
```

Repeat with `--env production`. Important:

- The R2 Workers API expects SSE-C keys as 64-char hexadecimal strings, not
  base64. Base64 keys fail with `SSE-C Key has invalid format`.
- Losing the key makes archived objects unrecoverable. Store it in the approved
  secret manager with an owner and rotation record.
- Rotating the key requires re-encrypting existing objects; deleting the old key
  first destroys access to the archive.

Production must not have `ALLOW_DEV_LOGIN`; even if set, it is ignored when
`APP_ENV=production`.

## 3. Google OAuth

For each environment, create an OAuth client (Web application) with scopes
`openid email profile` and the exact redirect URI:

```
<APP_ORIGIN>/api/auth/google/callback
```

`APP_ORIGIN` is set in `wrangler.jsonc` (`vars`). Mismatched origins produce
`redirect_uri_mismatch` at Google. While the consent screen is in testing mode,
add the organizers as test users.

## 4. Database migrations

```bash
npm run db:migrate:staging
npm run db:migrate:production
```

Migrations are additive. Expand first, deploy code, contract later; never drop
columns while an older Worker version may still serve traffic. Roll back code
before rolling back schema, and never run a destructive migration without a
verified export.

## 5. Deploy

```bash
npm run deploy:staging     # build + wrangler deploy --env staging
# smoke test staging with non-production accounts
npm run deploy:production  # after approval
```

Staging smoke checklist:

1. Google login returns to the intended page and sets a session cookie.
2. Create an event; verify the stored times in UTC.
3. Create an invitation with and without email; verify the email Worker result.
4. Open the link while signed out → Google → confirmation screen.
5. Accept, try the link again → revoked/already-member alerts.
6. Add two more participants, pass the deadline, draw.
7. Participant sees only their own assignment; organizer map follows the
   configured reveal setting.
8. Archive job behavior: trigger it only with disposable staging data.

## 6. Rollback

```bash
npx wrangler deployments list --env production
npx wrangler rollback <deployment-id> --env production
```

- Worker rollback is safe for additive schema changes.
- Do not roll back a schema that new data already depends on; restore from the
  pre-change export instead.
- A completed draw must never be regenerated during rollback. The unique draw
  row and assignments remain authoritative.
- R2 archive writes are idempotent per event key (`events/<id>.json`).

## 7. Email contract

The app calls the environment email Worker through the service binding:

```
POST https://email.internal/v1/send
Content-Type: application/json

{
  "idempotencyKey": "invitation:<invitation-id>",
  "template": "secret-santa-invitation",
  "to": "friend@example.com",
  "data": {
    "eventTitle": "Christmas 2030",
    "organizerName": "Olga",
    "inviteUrl": "https://.../invite/<token>",
    "deadline": "2030-12-20T23:00:00.000Z"
  }
}
```

- 2xx → recorded as `sent`.
- Non-2xx, missing binding, or network failure → recorded as `failed`; the
  invitation is still created and the link is returned to the organizer.
- `idempotencyKey` is stable per invitation; the email Worker must deduplicate
  on it.
- The app never receives provider credentials.
- The template ID remains `secret-santa-invitation` until fmail-staging and
  fmail-production accept a renamed ID.
- The external email Worker is the HTML rendering boundary. It must enable
  output escaping and use context-appropriate encoding for `href` and address
  fields; this app sends the values verbatim.

## 8. Retention job

Production cron: `17 3 * * *` (03:17 UTC):

- Archive events whose `starts_at` is ≥90 days in the past.
- Purge events archived ≥90 days ago (R2 object + D1 rows).
- Prune expired sessions and OAuth state.

Failure behavior: if `ARCHIVE_SSEC_KEY` is missing/invalid or the R2 write
fails, the event is **not** hidden. Check logs for
`archive_key_missing_or_invalid` and retry after fixing the secret.

## 9. Observability and abuse controls

- `observability.enabled` is on; use `npx wrangler tail --env production`.
- Alert on 5xx, `archive_key_missing_or_invalid`, and repeated
  `invitation_email_unreachable`.
- Add Cloudflare Rate Limiting rules for `/api/auth/*` and
  `/api/invitations/*` (for example 20 requests/minute per IP) and consider
  Turnstile on the dev login only if it is ever exposed outside local dev.
- Logs exclude tokens, emails, and assignments. Invitation tokens are part of
  the URL path, so restrict log retention/export for this Worker; tokens are
  single-use and expire at the deadline.
- `public/_headers` sets CSP/security headers on static routes and
  `X-Robots-Tag: noindex`; `robots.txt` disallows crawling.

## 10. Backup

The R2 archive is a retention artifact, not a live backup. Take periodic
logical backups before risky migrations:

```bash
npx wrangler d1 export amigo-secreto-production --remote --output backup.sql
```

Store backups encrypted and outside the application account.

## 11. Cost

Forecast (recheck current pricing at deploy time):

| Usage                                    | Monthly                     |
| ---------------------------------------- | --------------------------- |
| Workers Free within daily limits         | $0                          |
| Workers Paid minimum (predictable quota) | ~$5                         |
| D1 within included rows/storage          | $0                          |
| R2 ≤10 GB, ≤1M Class A, ≤10M Class B     | $0                          |
| Domain (optional)                        | registration/renewal        |
| Email provider                           | depends on the email Worker |

Practical budget: **$5/month**, with a **$15/month** ceiling for small growth and
a **$30/month** alert threshold. Configure a Workers spending limit and R2
usage alerts. Excluded: taxes, domain, paid observability.

## 12. Local parity gaps

- Miniflare validates SSE-C calls but not real bucket policies, key rotation, or
  IAM.
- Google's real token exchange is only testable in staging.
- Email delivery and provider deduplication require the real email Worker.
- Edge WAF/rate limiting is not emulated.
