# Deployment runbook

Owner: `<deployment-owner>` (Cloudflare: `<cloudflare-owner>`, Google:
`<google-cloud-owner>`, Access: `<access-owner>`)

Use this runbook with [checklists.md](checklists.md). Staging is deployed and
verified first; production is deployed only after staging passes and the
release is approved.

**Preferred path:** the GitLab pipeline ([gitlab-ci.md](gitlab-ci.md)) runs
`npm run check`, applies the environment's pending D1 migrations, and deploys
the Worker. Push to `staging` for staging; production is the manual
`deploy_production` job on `main`. The manual commands below remain the
fallback for local/offline work, emergencies, or a pipeline outage.

## Standard deploy sequence

### A. Preconditions

1. `npm ci` completes on the release commit.
2. A local `wrangler.jsonc` was created from `wrangler.jsonc.example`, and
   `npm run check` passes (format, lint, typecheck, unit tests, Worker tests,
   build).
3. All placeholders that must be replaced are replaced:
   - D1 `database_id` values in `wrangler.jsonc` (no all-zero UUIDs).
   - Staging `ACCESS_AUD` in `wrangler.jsonc` (no `REPLACE_WITH_` value).
4. Secrets for the target environment are present in Cloudflare, including
   `EMAIL_FROM` matching that environment's FMail `ALLOWED_SENDERS`; the app
   Worker is allowlisted as an FMail RPC consumer; the `EMAIL` Service Binding
   points to `fmail-staging` / `fmail-production`.
5. For staging, the Access application exists with a 6-hour session and an
   allowlist policy, and reviewers are also Google test users in
   `amigo-secreto-staging`.
6. For production, Google OAuth consent screen is published in
   `amigo-secreto-production`, and there is **no** Access application on the
   production hostname.
7. All migrations in `migrations/` that the release needs are applied before
   the Worker is deployed; the pipeline does this automatically. Historical
   notes: migration 0005 rebuilds `invitations` preserving all rows and the
   previous statuses; migration 0006 adds columns and an index additively.
   Older Workers keep working after both; `users.google_sub` stays in place
   for rollback compatibility.
8. Rollback path is known (current deployment ID recorded).

### B. Staging

Pipeline: push to `staging`. Manual fallback:

```bash
npm ci
npm run check
npx wrangler deploy --dry-run --env staging
npm run db:migrate:staging
npm run deploy:staging
```

Expected result: checks pass, dry-run shows staging bindings and vars, migration
is applied, and `https://amigosecreto-staging.filipefariasc.dev` serves the app
behind Cloudflare Access.

Verify staging:

1. Unauthenticated request redirects to Cloudflare Access login.
2. Sign in as an allowlisted reviewer and Google test user; app loads.
3. DevTools shows `amigo_secreto_session` with `Max-Age=21600`.
4. `GET /api/config` reports `environment: "staging"`, `devLoginEnabled:
false`, `googleLoginEnabled: true`.
5. Open `/`, `/privacy`, and `/terms` (after the Access login): they render
   in the brand style and pt-BR with the visible last-updated date and footer
   links, without an app session. Opening `/dashboard` signed out redirects to
   login with the correct `returnTo`.
6. Create an event with and without a BRL gift range; organizer enters local
   time and timezone; inspect the stored/displayed time and range.
7. Add a participant wishlist (“Deixar uma pista”), edit it, and verify accepted
   members see it while the invitation preview shows only the budget.
8. Create invitations with and without email; verify FMail accepts the branded
   HTML RPC request (or records `disabled`/link-only when transport is
   unconfigured, or `failed` when rejected, while still returning the link).
9. Open an invite link signed out → Google → confirmation screen; accept once;
   reopen the link → already-member/revoked response.
10. Add participants, pass a disposable deadline (staging data only), draw.
    Verify the sealed envelope reveals only after “Abrir meu amigo secreto”
    and shows the recipient's latest hint; check reduced motion.
11. Verify each participant receives an assignment email through FMail with
    only their own recipient name/event link, and the organizer summary shows
    sent counts. If pending/failed/unknown rows exist, click “Verificar e
    reenviar e-mails”: verify the confirmation prompt (cancel sends nothing;
    confirm re-checks/re-sends without resending sent rows).
12. Verify each participant sees only their own assignment, the organizer map
    follows the configured reveal setting, and budget/settings lock after draw.
13. Check `curl -sI https://amigosecreto-staging.filipefariasc.dev/` shows
    `Cache-Control: public, max-age=300, must-revalidate` (after Access auth);
    `/api/*` remains `no-store` and hashed assets immutable.
14. If testing retention, use only disposable staging data and restore
    `ARCHIVE_ENABLED=false` afterward; snapshot schema version 2 includes budget
    and hints and purge removes delivery rows.
15. Check `npx wrangler tail --env staging` for unexpected `access_denied`,
    `email_transport_disabled`, `id_token_rejected`, `assignment_email_*`, or
    unhandled errors.
16. Reschedule while collecting (“Alterar data e prazo”): dates update for all
    members, pending invitations follow the new deadline (including a pending
    link whose old deadline had passed), consumed/revoked links stay terminal,
    and no email is sent.
17. Draw confirmation (minimum 4 participants): participants see the assignment
    before confirmation with zero assignment emails; confirmation sends one email
    per assignment and locks reschedule, removal, exit, and invitations; a
    post-draw personal invitation plus acceptance leaves the draw stale until
    “Sortear novamente”/“Reparar corrente”.

### C. Production

Requires explicit release approval from `<deployment-owner>`. In GitLab, run
the manual `deploy_production` job on `main` (approve it when a deployment
approval rule exists). Manual fallback:

```bash
npx wrangler deploy --dry-run --env production
npm run db:migrate:production
npm run deploy:production
```

Expected result: production hostname serves the app publicly without a
Cloudflare Access redirect, and `GET /api/config` reports
`googleLoginEnabled: true`.

Verify production:

1. `curl -sI https://amigosecreto.filipefariasc.dev/` returns the app response
   (no Access redirect). `/`, `/privacy`, and `/terms` load without an app
   session; `/dashboard` redirects to login.
2. Google sign-in works with a non-test account (published consent screen) and
   returns to `/dashboard` by default.
3. Create and delete/ignore a smoke event with a BRL range and a wishlist; the
   full invitation and sealed-envelope reveal flow works for a signed-in
   participant.
4. After draw, assignment emails arrive through FMail with only the giver's own
   recipient; the organizer retry button asks for confirmation and never resends
   sent rows.
5. `GET /api/health` returns `{"status":"ok", ...}`.
6. The privacy policy shows the contact `contato@filipefariasc.dev`,
   last-updated date, and the wishlist/budget/assignment-email disclosures.
7. `npx wrangler tail --env production` shows no unhandled errors.
8. Confirm the retention cron is enabled (`17 3 * * *`) and logs
   `retention_run` / assignment email retry work when it occurs.

## Rollback

### Worker rollback

```bash
npx wrangler deployments list --env <environment>
npx wrangler rollback <deployment-id> --env <environment>
```

Verify `/api/health` and the login flow after rollback. Worker rollback is safe
for additive or data-preserving schema changes; if a schema change is
incompatible, restore from the pre-change D1 export instead of rolling back
only code. A completed draw is never regenerated; assignments remain
authoritative.

### Config or secret rollback

1. Restore the previous `wrangler.jsonc` values (Access AUD, APP_ORIGIN,
   session TTL) and redeploy that environment.
2. Restore previous secret values with `npx wrangler secret put <NAME> --env
<environment>`, or delete the secret with `npx wrangler secret delete` to
   disable that integration.
3. For Google credentials, restore the previous secret and rotate/revoke the
   temporary client in Google Cloud.
4. For staging Access AUD changes, update the AUD in `wrangler.jsonc` and
   deploy staging; until the Access edge and Worker AUD match, staging returns
   `403 access_denied`.

## Incident procedures

### Staging returns `403 access_denied`

1. Run `npx wrangler tail --env staging` and read the `access_denied` reason.
2. Fix based on reason:
   - `access_config_aud_missing`, `access_config_team_domain_invalid`: correct
     `ACCESS_*` vars in `wrangler.jsonc` and redeploy staging.
   - `access_jwt_missing`, `invalid_issuer`, `invalid_audience`: check the
     Access application domain, team domain, and AUD tag; fix Access or config.
   - `jwks_unavailable`, `invalid_jwks`: check Cloudflare's cert endpoint
     `https://filipefariasc.cloudflareaccess.com/cdn-cgi/access/certs`; retry
     after Cloudflare recovers. The Worker fails closed during the outage.
   - `key_not_found`, `invalid_signature`: verify team domain/config; allow the
     60-second refresh cooldown to pass, or check whether the Access
     application was recreated with a new team/signing key.
3. Do not disable Access or set `ACCESS_REQUIRED=false` on staging as a quick
   workaround.

### Google login fails

- Login page says `O login não está configurado neste ambiente`: the Worker has
  no `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` for that environment. Set them as
  **Secrets** (`npx wrangler secret put ... --env <env>` or dashboard, type
  Secret) and verify with `npx wrangler secret list --env <env>`. Values saved
  as plain-text Variables are replaced by `wrangler deploy`, so they appear to
  need resetting after every deploy; Secrets persist.
- `redirect_uri_mismatch` / `invalid_client`: compare Google client redirect
  URI, `APP_ORIGIN`, and secrets for that environment; fix and retry.
- Staging reviewer rejected: confirm the account is both in the Access
  allowlist and a Google testing user for `amigo-secreto-staging`.
- Worker logs `id_token_rejected`: inspect the `name` field; likely audience,
  nonce, issuer, expiry, or signature mismatch. Never log the token.

### API returns `internal_error` (500)

- The response never carries internals; run `npx wrangler tail --env <env>`
  and read the `unhandled_request_error` entry (`name` + `message`).
- `no such table: ...` means the environment's D1 database is missing
  migrations: run `npm run db:migrate:staging` or `db:migrate:production`, and
  verify with `npx wrangler d1 migrations list <database> --env <env> --remote`.
- `... did not persist` means the database write failed; fix the data layer
  (constraints, schema), not the handler.
- Do not return the exception detail to clients to "fix" it.

### Invitation or assignment email fails

- Staging/production log `email_transport_disabled` when the `EMAIL` binding or
  `EMAIL_FROM` is missing. Invitations then record `disabled` and the UI shows
  the link-only message; assignments stay pending without failing the draw.
  Verify the binding and secret before retrying.
- Invitation logs use `invitation_email_unreachable` /
  `invitation_email_rejected`; the invitation is still created and the link is
  returned to the organizer. Retry by creating a new invitation; idempotency is
  per invitation. Locally, `dev/fmail-stub` captures mail at
  `/api/dev/email-previews` instead of sending.
- Assignment logs use `assignment_email_unreachable`,
  `assignment_email_not_sent`, `assignment_email_delivery_error`, and
  `assignment_email_retry_failed`; the draw is never undone. Verify the `EMAIL`
  RPC Service Binding points to `fmail-staging`/`fmail-production`, `EMAIL_FROM`
  matches FMail `ALLOWED_SENDERS`, and the app Worker is allowed as an FMail RPC
  consumer. Check the organizer summary and use “Verificar e reenviar e-mails”
  after correcting configuration; pending/unknown keys are reused, failed/error
  deliveries get a new attempt key.
- Never log addresses, names, subjects, or email bodies.

### Retention job failure

- Logs show `archive_key_missing_or_invalid`; events are **not** hidden when
  archiving fails. Fix `ARCHIVE_SSEC_KEY` or R2 access and rerun the cron; see
  [operations.md §8](../operations.md#8-retention-job).

### Monitoring signals

- Events worth alerting on: `access_denied` (spikes), `unhandled_request_error`,
  `email_transport_disabled`, `id_token_rejected`,
  `invitation_email_unreachable`, `assignment_email_unreachable`,
  `assignment_email_not_sent`, `assignment_email_delivery_error`,
  `assignment_email_retry_failed`, `archive_key_missing_or_invalid`, and
  `retention_run` failures.
- Logs contain event names, reason codes, and statuses only; never tokens,
  emails, names, photo URLs, wishlists, assignments, or email bodies.
