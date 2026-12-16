# Deployment checklists

Owner: `<deployment-owner>`

Copy the relevant checklist into the release record and check every item with
evidence (command output or smoke-test result).

## Pre-deployment

- [ ] Release commit is identified and `git status` is clean.
- [ ] `npm ci` and `npm run check` pass.
- [ ] Local `wrangler.jsonc` (copied from `wrangler.jsonc.example`) has real D1
      `database_id` values for the target environment (no
      `00000000-0000-0000-0000-000000000000`).
- [ ] Staging only: `ACCESS_AUD` is the real staging AUD (no `REPLACE_WITH_`).
- [ ] Staging only: `ACCESS_TEAM_DOMAIN` is
      `filipefariasc.cloudflareaccess.com`, `ACCESS_REQUIRED=true`, and
      `SESSION_TTL_HOURS=6`.
- [ ] Production only: `ACCESS_REQUIRED=false`, no Access application exists on
      `amigosecreto.filipefariasc.dev`, and `SESSION_TTL_HOURS` is unset.
- [ ] `workers_dev` and `preview_urls` are `false`; custom-domain routes match
      the environment hostnames.
- [ ] Google OAuth client exists for the environment with the exact redirect
      URI; credentials are stored as Worker secrets.
- [ ] `ARCHIVE_SSEC_KEY` (64 hex chars) is stored in the secret manager and
      Worker secrets (production; staging only if enabling archive tests).
- [ ] Email Worker RPC service binding names are `fmail-staging` /
      `fmail-production`, the Workers are deployed, and the app Worker is
      allowlisted as an FMail RPC consumer.
- [ ] `EMAIL_FROM` is stored as a Worker secret per environment and matches
      that environment's FMail `ALLOWED_SENDERS`.
- [ ] No secrets, real allowlist emails, or personal data are staged in git.
- [ ] Migrations `0002_auth_identities.sql`,
      `0003_gift_rules_and_wishlists.sql`,
      `0004_assignment_email_deliveries.sql`,
      `0005_invitation_email_disabled.sql`, and
      `0006_open_invites_and_email_resend.sql` are applied before deploy.
      Migration 0005 rebuilds `invitations` preserving all rows and previous
      statuses; migration 0006 is additive.
- [ ] Previous successful deployment ID is recorded for rollback.
- [ ] `npx wrangler deploy --dry-run --env <environment>` lists the expected
      bindings and vars.

## Staging deployment

- [ ] Access application has a 6-hour session, Google IdP, and an email
      allowlist policy only (no Bypass/Everyone).
- [ ] Reviewers are Google test users in `amigo-secreto-staging`.
- [ ] `npm run db:migrate:staging` applied successfully.
- [ ] `npm run deploy:staging` succeeded; custom domain route is active.
- [ ] Unauthenticated staging request redirects to Cloudflare Access.
- [ ] Non-allowlisted Google account is denied by Access.
- [ ] Allowlisted Google account signs in; `amigo_secreto_session` cookie has
      `Max-Age=21600`.
- [ ] `GET /api/config` shows staging, dev login disabled, Google login
      enabled.
- [ ] `/`, `/privacy`, and `/terms` render in the brand style and pt-BR
      after Access login without an app session; last-updated date and footer
      links are visible. `/dashboard` signed out redirects to login.
- [ ] Create event with/without BRL range, set a wishlist, verify accepted
      members see it while invitation preview shows only the budget; send
      invitation email, open invite link signed out → Google → confirmation,
      accept, reopen → already-member alert, draw with >= 3 participants,
      verify sealed-envelope reveal and latest recipient hint, private
      assignment view verified, settings/budget locked after draw.
- [ ] Each participant receives a branded HTML FMail assignment email with only
      their own recipient; organizer summary shows sent counts. Trigger retry
      with a pending/failed/unknown case: cancel sends nothing; confirm
      re-checks and never resends sent rows.
- [ ] “Quem começa a presentear?” picks locally, changes on repeat, and resets
      on reload without any API/DB write.
- [ ] Draw assignments form one single cycle (no separate sub-groups).
- [ ] `/` response has `Cache-Control: public, max-age=300, must-revalidate`;
      `/api/*` stays `no-store`; hashed assets remain immutable.
- [ ] Worker tail shows no unexpected `access_denied`,
      `email_transport_disabled`, `id_token_rejected`, `assignment_email_*`,
      or unhandled errors.
- [ ] Staging data used for destructive tests is disposable and cleaned up.

## Production deployment

- [ ] Staging verification passed and release approval recorded.
- [ ] `wrangler deploy --dry-run --env production` passes.
- [ ] `npm run db:migrate:production` applied successfully (or reported no
      pending migrations).
- [ ] `npm run deploy:production` succeeded.
- [ ] Production hostname responds without an Access redirect.
- [ ] `/`, `/privacy`, and `/terms` load publicly without an app session,
      show the footer links, operator/contact, last-updated date, and the
      wishlist/budget disclosures; `/dashboard` signed out redirects to login.
- [ ] Google login works for a non-test Google account and lands on `/dashboard`.
- [ ] Invitation link flow, budget preview, wishlist, and sealed-envelope reveal
      work for an invited participant.
- [ ] Assignment email delivery through FMail works and the retry confirmation
      never resends sent rows.
- [ ] `/` is served with the 5-minute revalidated cache header; `/api/*`
      remains `no-store`.
- [ ] `/api/health` returns `status: "ok"`.
- [ ] Worker tail shows no unhandled errors.
- [ ] Retention cron schedule `17 3 * * *` is active; retention failure logs
      are included in monitoring.

## Rollback readiness

- [ ] Rollback owner is identified and available.
- [ ] Current deployment ID is recorded; `wrangler deployments list` works for
      the environment.
- [ ] Rollback triggers defined: elevated 5xx, auth failure for all users,
      data corruption risk, or Access misconfiguration that cannot be fixed
      quickly.
- [ ] Data safety: migrations are additive or data-preserving; a destructive
      migration has a verified pre-change D1 export.
- [ ] After rollback: `/api/health`, login, invitation flow, and (staging)
      Access login are re-verified.
- [ ] Incident/rollback notes recorded in the release record.
