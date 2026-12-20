# GitLab CI/CD

This guide configures the GitLab project so pushes deploy **Amigo Secreto** to
Cloudflare. It complements [operations.md](../operations.md) (secrets,
migrations, retention, rollback) and the [runbook](runbook.md) (release
verification).

## Pipeline behavior

The pipeline is defined in `.gitlab-ci.yml`:

| Branch    | Environment | Trigger                                            |
| --------- | ----------- | -------------------------------------------------- |
| `staging` | Staging     | Automatic on every push                            |
| `main`    | Production  | Manual job (`deploy_production`) after an approval |
| any other | None        | Tests and security scans only; no deployment       |

Stages:

1. `test` - `check` (`npm run check`) plus SAST.
2. `secret-detection` - GitLab Secret Detection.
3. `deploy` - `deploy_staging` or `deploy_production`.

Each deploy job, in order:

1. Renders the gitignored `wrangler.jsonc` from the committed
   `wrangler.jsonc.example` using environment-scoped variables.
2. Applies pending D1 migrations for that environment
   (`npm run db:migrate:<environment>`).
3. Builds and deploys the Worker (`npm run deploy:<environment>`).

Because the migration and the deploy run in the same job, a failed migration
fails the job and the new Worker is never deployed. A retried job re-runs the
migration safely: D1 applies only migrations that are still pending.

## 1. Protect the deploy branches

**Settings -> Repository -> Protected branches** (path varies slightly by
GitLab version):

- Protect `main`: allowed to merge `Maintainers`, allowed to push
  `No one` (or `Maintainers` if you push directly).
- Protect `staging`: same policy.

Protected branches are required: protected CI/CD variables are only exposed to
jobs running on protected branches. Without this, deploy jobs fail to
authenticate.

## 2. Create the environments

Environments are created automatically on the first pipeline, or manually in
**Operate -> Environments**:

- `staging` - `https://amigosecreto-staging.filipefariasc.dev`
- `production` - `https://amigosecreto.filipefariasc.dev`

Production deployment approvals (GitLab Premium) are configured on the
environment: **Operate -> Environments -> production -> Edit**, or
**Settings -> CI/CD -> Protected environments**. On the Free tier the manual
`deploy_production` job plus protected branch and protected variables are the
gate. Both paths are documented here so the pipeline works on any tier.

## 3. Add CI/CD variables

**Settings -> CI/CD -> Variables**. Add one row per variable and environment
scope (the environment scope dropdown limits a variable to jobs in that
environment):

| Variable                | Environment scope | Masked | Protected | Value source                                  |
| ----------------------- | ----------------- | ------ | --------- | --------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | `staging`         | Yes    | Yes       | Staging-scoped Cloudflare API token           |
| `CLOUDFLARE_API_TOKEN`  | `production`      | Yes    | Yes       | Production-scoped Cloudflare API token        |
| `CLOUDFLARE_ACCOUNT_ID` | `*` (all)         | Yes    | Yes       | Cloudflare account ID                         |
| `D1_DATABASE_ID`        | `staging`         | Yes    | Yes       | `amigo-secreto-staging` D1 database ID        |
| `D1_DATABASE_ID`        | `production`      | Yes    | Yes       | `amigo-secreto-production` D1 database ID     |
| `ACCESS_AUD`            | `staging`         | Yes    | Yes       | Staging Cloudflare Access application AUD tag |

Notes:

- Masked is optional but recommended. GitLab rejects masking for values that
  do not meet its masking rules; if that happens, keep the variable protected
  and unmasked rather than weakening the value. Never disable protection.
- Two `CLOUDFLARE_API_TOKEN` rows with different environment scopes are
  intentional: a compromised staging token cannot deploy to production.
- `D1_DATABASE_ID` and `ACCESS_AUD` are identifiers, not secrets, but they are
  kept out of the repository because they identify live resources.
- Do not add secrets to `.gitlab-ci.yml`; the file contains variable names only.

Where to find each value:

- **Cloudflare account ID**: Workers & Pages dashboard, or `npx wrangler whoami`.
- **D1 database IDs**: `npx wrangler d1 list`, or the D1 dashboard.
- **Staging Access AUD**: Zero Trust -> Access -> Applications -> the staging
  application -> Application Audience (AUD) Tag.

## 4. Create the Cloudflare API tokens

Create one token per environment in the Cloudflare dashboard: **My Profile ->
API Tokens -> Create Token -> Custom token**, or **Manage Account -> Account API
Tokens** for an account-owned token. Account-owned tokens are recommended for
CI because they are not tied to a person who may leave the organization.

Use an **account-scoped** token (account-owned, or a user token scoped to the
whole account and zone). Do not scope it to an **Individual Worker**: Custom
Domains do not support per-Worker roles, and Wrangler's dashboard metadata
check then fails with `403` (`10000`) even though other Worker calls succeed.

Permissions for this pipeline, by scope, service, and permission:

| Scope   | Service        | Permission              | Motive                                                                                                                                                                                                  |
| ------- | -------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account | Workers        | `Workers Scripts: Edit` | Upload the Worker script and static assets, and update its versions, settings, schedules, and Custom Domain binding. Wrangler also reads Worker, binding, subdomain, and domain metadata during deploy. |
| Account | D1             | `D1: Edit`              | Read the applied-migration state and execute pending migrations against the environment's database.                                                                                                     |
| Zone    | Workers Routes | `Workers Routes: Edit`  | Attach, update, or remove the environment's Custom Domain on `filipefariasc.dev`.                                                                                                                       |

Cloudflare is renaming these permissions from `Edit` to `Write`; newer
dashboards may show `Workers Scripts: Write`, `D1: Write`, and
`Workers Routes: Write`. They are the same permissions.

Not required for this pipeline (do not grant them "just in case"):

- **Zone DNS Edit**: Custom Domains create and manage their DNS record and
  certificate through the Workers Domains API. Add DNS access only if a
  pre-existing conflicting record must be overridden by the deploy itself.
- **Account Settings Read**: Wrangler only needs it to discover accounts when
  `CLOUDFLARE_ACCOUNT_ID` is unset. The pipeline sets it.
- **Zone Read**: Wrangler lists zones only to validate ordinary (non-Custom
  Domain) routes. Both environments use `custom_domain: true`.
- **R2, Workers KV, Queues**: resource bindings are deployed with the Worker;
  they do not need separate API permissions.

- Account resources: only the Amigo Secreto Cloudflare account.
- Zone resources: only `filipefariasc.dev`.
- Set an expiry where your organization allows it, and record the owner in the
  release record.
- The token value is shown once. Store it directly in the GitLab variable (and
  your password manager); never paste it in a commit, issue, chat, or log.

`wrangler` reads `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the
job environment automatically. To verify a token before adding it to GitLab,
run it locally (it lists the token's permissions, never the token value):

```bash
CLOUDFLARE_API_TOKEN=<token> npx wrangler whoami
```

## 5. Runner requirements

- A runner available to this project (no `tags:` are set in `.gitlab-ci.yml`;
  if your runner is tagged, add the same tag to the `check` and deploy jobs).
- Network egress to `registry.npmjs.org` (or your npm mirror) and
  `api.cloudflare.com`.
- Docker executor with the `node:22` image, or a shell runner with Node.js
  22.19 or newer.

No deployment secrets or Cloudflare credentials belong on the runner host;
they only exist in protected GitLab variables.

## 6. First pipeline

1. Push a commit to `staging`:
   ```bash
   git push origin <commit>:staging
   ```
2. Watch **Build -> Pipelines**: `check`, `sast`, `secret_detection`, then
   `deploy_staging`.
3. Confirm the migration output lists no unexpected pending migration and the
   deploy succeeds.
4. Smoke-test staging with the [checklists](checklists.md#staging-deployment)
   (Cloudflare Access login, invitation flow, cancellation, draw).
5. Merge to `main`:
   ```bash
   git push origin main
   ```
6. Open the pipeline for `main`. `deploy_production` is a **manual** job. Click
   Play, then approve if a deployment approval rule is configured.
7. Verify production with the
   [production checklist](checklists.md#production-deployment).

## Verification

After each deploy, confirm:

- The job log shows `No migrations to apply` or the expected migration names,
  then a successful `wrangler deploy`.
- `GET /api/health` returns `status: "ok"`.
- `wrangler deployments list --env <environment>` (locally) shows the new
  deployment.
- No secret value appears in the job log. GitLab masks protected variables;
  still check the log before sharing it.

Retrying a failed deploy job is safe: D1 applies only migrations that are still
pending, and `wrangler deploy` uploads the same commit again. Retry from
**Build -> Pipelines -> the pipeline -> Retry**. Do not retry a production job
without the same approval that the first run required.

## Troubleshooting

| Symptom                                                                                              | Cause and fix                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render fails: `D1_DATABASE_ID must be...`                                                            | Variable missing, scoped to another environment, or still the zero UUID. Fix the scope/value.                                                                                                                                                                                                                                                                                                                                                 |
| Render fails: `ACCESS_AUD must be...`                                                                | `ACCESS_AUD` is missing for staging or still the example placeholder.                                                                                                                                                                                                                                                                                                                                                                         |
| `Authentication error` / Cloudflare `10000`                                                          | Token missing, expired, scoped to the wrong account or zone, scoped to an Individual Worker, or lacking a permission. Check the token table above.                                                                                                                                                                                                                                                                                            |
| `Unable to fetch bindings, routes, or services metadata from the dashboard. Please try again later.` | Wrangler found an existing Worker that was last deployed from the dashboard and is comparing its remote configuration. For Custom Domains it reads `/workers/domains/records`; an Individual Worker token, or one without account-level `Workers Scripts: Edit`, gets `403`/`10000` there while other calls succeed. Recreate the token with the permissions above, update the protected variable, and rerun. Retrying alone will not fix it. |
| `D1 database ... not found`                                                                          | Wrong `D1_DATABASE_ID` or the token has no D1 access.                                                                                                                                                                                                                                                                                                                                                                                         |
| Job waits on `deploy_production`                                                                     | Expected: manual job. Click Play; if approvals are enabled, an authorized user must approve.                                                                                                                                                                                                                                                                                                                                                  |
| `npm ci` fails                                                                                       | `package-lock.json` and `package.json` disagree; run `npm install` locally, review, and commit the lockfile.                                                                                                                                                                                                                                                                                                                                  |
| Staging returns `403 access_denied` after deploy                                                     | Access AUD/team-domain mismatch; see [runbook](runbook.md#staging-returns-403-access_denied). Do not disable Access.                                                                                                                                                                                                                                                                                                                          |
| `wrangler.jsonc` missing                                                                             | The render step did not run or failed; it is generated per job and never committed.                                                                                                                                                                                                                                                                                                                                                           |

## Token rotation and revocation

1. Create the replacement token with the same scopes.
2. Update the matching protected variable in GitLab.
3. Run the pipeline for that environment and verify the deploy.
4. Revoke the old token in Cloudflare.
5. On suspected leak: revoke first, rotate, then audit Cloudflare and GitLab
   logs. Rewriting Git history does not replace rotation.

## Rollback

- **Preferred:** revert the offending commit and let the pipeline deploy the
  reverted code forward.
- **Immediate:** use the Worker rollback from
  [operations.md section 6](../operations.md#6-rollback) with the previous
  deployment ID. The pipeline cannot choose the right deployment ID
  automatically, so this stays manual.
- **D1:** migrations are not rolled back automatically. Restore from a
  pre-change export when a schema change is incompatible; see
  [operations.md section 10](../operations.md#10-backup).
- Re-verify `/api/health`, login, and the invitation flow after any rollback.
