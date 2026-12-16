# Cloudflare infrastructure

Owner: `<cloudflare-owner>` (deployment owner: `<deployment-owner>`)

Amigo Secreto runs as one Worker per environment with static assets, D1, R2,
and a service binding to the environment-specific email Worker. Wrangler
(`4.173.1`, installed via `npm ci`) is the deployment tool for this existing
`wrangler.jsonc` project.

## Prerequisites

- Cloudflare account with the `filipefariasc.dev` zone active.
- `npx wrangler login` completed for an account that can create Workers, D1,
  R2, custom domains, and secrets.
- Existing email Workers named `fmail-staging` and `fmail-production`.
- Google OAuth credentials prepared per [google-oauth.md](google-oauth.md).
- Cloudflare Access application prepared per
  [cloudflare-access.md](cloudflare-access.md) for staging.

## Environment configuration

| Setting              | Local                   | Staging                                                         | Production                                                   |
| -------------------- | ----------------------- | --------------------------------------------------------------- | ------------------------------------------------------------ |
| Worker name          | `amigo-secreto`         | `amigo-secreto-staging`                                         | `amigo-secreto-production`                                   |
| Custom domain        | none (`localhost:8787`) | `staging.amigosecreto.filipefariasc.dev`                        | `amigosecreto.filipefariasc.dev`                             |
| Static assets        | `./dist`                | `./dist`, `run_worker_first: true` (Access check on all routes) | `./dist`, `run_worker_first: ["/api/*"]`                     |
| D1 binding `DB`      | local state             | `amigo-secreto-staging`                                         | `amigo-secreto-production`                                   |
| R2 binding `ARCHIVE` | local bucket            | `amigo-secreto-archive-staging`                                 | `amigo-secreto-archive-production`                           |
| Email binding        | none                    | RPC service binding `fmail-staging` + `EMAIL_FROM` secret       | RPC service binding `fmail-production` + `EMAIL_FROM` secret |
| `APP_ORIGIN`         | `http://localhost:8787` | `https://staging.amigosecreto.filipefariasc.dev`                | `https://amigosecreto.filipefariasc.dev`                     |
| `ARCHIVE_ENABLED`    | `false`                 | `false`                                                         | `true`                                                       |
| Access               | disabled                | `ACCESS_REQUIRED=true`, team domain and AUD tag                 | `ACCESS_REQUIRED=false`                                      |
| Session TTL          | `SESSION_TTL_DAYS=30`   | `SESSION_TTL_HOURS=6`                                           | 30 days default                                              |
| Cron                 | none                    | none                                                            | `17 3 * * *` (03:17 UTC)                                     |

`workers_dev` and `preview_urls` are `false` for both deployed environments and
at the top level. Deployments are reachable only through the configured custom
domains.

## 1. Create D1 and R2 resources

```bash
npx wrangler d1 create amigo-secreto-staging
npx wrangler d1 create amigo-secreto-production
npx wrangler r2 bucket create amigo-secreto-archive-staging
npx wrangler r2 bucket create amigo-secreto-archive-production
```

Expected result: both D1 databases and both R2 buckets are created. Copy each
D1 `database_id` into the matching `env.*.d1_databases` entry in
`wrangler.jsonc`, replacing the all-zero placeholder UUIDs. The repository ships
placeholder UUIDs on purpose and should not be deployed until they are
replaced.

The R2 buckets stay private; the app accesses them through the `ARCHIVE`
binding only.

## 2. Confirm email Worker service bindings

`services[].service` is the **Worker script name**, not the numeric Worker ID:

- staging: `fmail-staging`
- production: `fmail-production`

Update `wrangler.jsonc` if the actual script names differ. The app calls FMail
through the Worker RPC Service Binding method `sendEmail` with direct branded
HTML content (no stored template ID); the app Worker must be allowlisted
as an FMail RPC consumer, and `EMAIL_FROM` must match the FMail
`ALLOWED_SENDERS` secret. See [operations.md §7](../operations.md#7-email-contract).

## 3. Secrets

Set secrets per environment with `wrangler secret put` (Wrangler prompts; never
pass secrets as arguments):

```bash
npx wrangler secret put GOOGLE_CLIENT_ID --env staging
npx wrangler secret put GOOGLE_CLIENT_SECRET --env staging
npx wrangler secret put ARCHIVE_SSEC_KEY --env staging
npx wrangler secret put EMAIL_FROM --env staging

npx wrangler secret put GOOGLE_CLIENT_ID --env production
npx wrangler secret put GOOGLE_CLIENT_SECRET --env production
npx wrangler secret put ARCHIVE_SSEC_KEY --env production
npx wrangler secret put EMAIL_FROM --env production
```

`EMAIL_FROM` must be a verified sender in the matching environment's FMail
`ALLOWED_SENDERS`; keep real addresses out of git. Missing `EMAIL_FROM` or the
`EMAIL` binding disables sending without failing a draw.

Generate the R2 SSE-C key with `openssl rand -hex 32` (exactly 64 hexadecimal
characters). Store each key in the approved secret manager with an owner and
rotation record. Losing the key makes archived objects unrecoverable; never
reuse a key across environments.

Staging has `ARCHIVE_ENABLED=false`, so the archive key is only needed there if
the archive path is explicitly enabled for disposable test data. Production
requires the key for the daily retention job.

## 4. Custom domains and DNS

The Worker routes create the custom domains:

- staging: `staging.amigosecreto.filipefariasc.dev`
- production: `amigosecreto.filipefariasc.dev`

Both must be proxied through Cloudflare. If a conflicting DNS record or older
Worker route exists, remove it before deploying. Do not create `workers.dev` or
preview hostnames.

## 5. Migrations

Apply migrations before or with the code deploy (migrations are additive):

```bash
npm run db:migrate:local       # local only
npm run db:migrate:staging
npm run db:migrate:production
```

Expected result: each remote database lists the migration as applied and the
tables from `migrations/` exist. Never drop columns while an older Worker
version may still serve traffic; see [operations.md §4](../operations.md#4-database-migrations).

## 6. Build and deploy

```bash
npm ci
npm run check
npx wrangler deploy --dry-run --env staging
npx wrangler deploy --dry-run --env production
npm run deploy:staging
# after staging verification and approval:
npm run deploy:production
```

`deploy:*` scripts run `vite build` and then `wrangler deploy` for the target
environment.

Expected dry-run result for staging: assets read from `./dist`, bindings `DB`,
`ARCHIVE`, `EMAIL` (`fmail-staging`), `ASSETS`, and vars `APP_ENV=staging`,
`APP_ORIGIN=https://staging.amigosecreto.filipefariasc.dev`,
`ARCHIVE_ENABLED=false`, `ACCESS_REQUIRED=true`,
`ACCESS_TEAM_DOMAIN=filipefariasc.cloudflareaccess.com`, `ACCESS_AUD=<real
tag>`, `SESSION_TTL_HOURS=6`.

Expected dry-run result for production: bindings `DB`, `ARCHIVE`, `EMAIL`
(`fmail-production`), `ASSETS`, and vars `APP_ENV=production`,
`APP_ORIGIN=https://amigosecreto.filipefariasc.dev`,
`ARCHIVE_ENABLED=true`, `ACCESS_REQUIRED=false`.

Expected deploy result: Wrangler uploads the Worker and assets and reports the
custom domain route; both hostnames serve the app.

## 7. Rollback

```bash
npx wrangler deployments list --env <environment>
npx wrangler rollback <deployment-id> --env <environment>
```

- Worker rollback is safe for additive schema changes; roll back code before
  rolling back schema. Migration 0004 adds
  `assignment_email_deliveries`; older Workers keep working after it, and
  pending deliveries keep their idempotency keys for retry.
- Never regenerate a completed draw during rollback; the unique draw row and
  assignments are authoritative.
- R2 archive writes are idempotent per event key (`events/<id>.json`).
- Config/secret changes (for example Access AUD or Google credentials) require
  restoring the previous values and redeploying only when the Worker reads them
  from vars; secrets take effect on the next request once updated.

## 8. Cost notes

- Workers Free may cover small usage; Workers Paid starts around $5/month and
  gives predictable limits.
- Staging invokes the Worker for static routes because `run_worker_first: true`
  is required for Access verification. Production serves static assets at the
  edge without Worker invocation for non-API paths.
- D1 and R2 are expected to stay within free allowances for a small group;
  configure Workers spending limits and R2 usage alerts.
- See [operations.md §11](../operations.md#11-cost) for the budget baseline.
