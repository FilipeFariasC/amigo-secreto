# Deployment guide

This directory holds the step-by-step deployment documentation for **Amigo
Secreto**. It complements [operations.md](../operations.md), which remains the
reference for secrets, migrations, retention, backup, and cost.

## Environments

| Environment | Hostname                                         | Access                                                                    | App session      | Google Cloud project       |
| ----------- | ------------------------------------------------ | ------------------------------------------------------------------------- | ---------------- | -------------------------- |
| Local       | `http://localhost:8787`                          | Disabled (`ALLOW_DEV_LOGIN=true` for offline work)                        | 30 days (config) | optional                   |
| Staging     | `https://amigosecreto-staging.filipefariasc.dev` | Cloudflare Access (Google IdP, email allowlist) + Worker JWT verification | 6 hours          | `amigo-secreto-staging`    |
| Production  | `https://amigosecreto.filipefariasc.dev`         | None — public-facing for invitees                                         | 30 days          | `amigo-secreto-production` |

Both deployed environments use custom-domain Worker routes only. `workers_dev`
and `preview_urls` are disabled, so `*.workers.dev` and preview hostnames are
not alternate entry points.

Staging is the real edge test path: Cloudflare Access, Google consent screen in
testing mode, the real email Worker, and Google OAuth are verified there before
production. Production has no Cloudflare Access application because invitees
must be able to open invitation links with only a Google account.

## Ownership

| Role               | Owner (fill in per deployment) |
| ------------------ | ------------------------------ |
| Deployment owner   | `<deployment-owner>`           |
| Cloudflare owner   | `<cloudflare-owner>`           |
| Google Cloud owner | `<google-cloud-owner>`         |
| Access allowlist   | `<access-owner>`               |
| Privacy contact    | `<privacy-owner>`              |

Keep real names, email addresses, allowlists, client IDs, secrets, and AUD tags
out of the repository except for the non-secret hostnames and staging AUD tag
explicitly placed in `wrangler.jsonc` at deploy time. Never commit secrets.

## Prerequisites

- Cloudflare account with the `filipefariasc.dev` zone active and Zero Trust
  enabled (needed for staging Access).
- Google Cloud projects `amigo-secreto-production` and `amigo-secreto-staging`.
- Node.js >= 22.19 and npm (`npm ci` installs Wrangler 4.173.1 locally).
- A GitLab project with a runner (Docker executor, `node:22` image) for the
  automated pipeline; see [GitLab CI/CD](gitlab-ci.md).
- A local `wrangler.jsonc` copied from the committed `wrangler.jsonc.example`;
  the real file is ignored and holds the environment resource IDs.
- `npx wrangler login` with access to both Cloudflare Workers environments.
- `openssl` for generating the R2 SSE-C key.
- Existing FMail Workers `fmail-staging` and `fmail-production`, reachable via
  RPC service bindings, with the app Worker allowlisted as an RPC consumer and
  verified sender addresses in `ALLOWED_SENDERS` (matching `EMAIL_FROM`). Local
  development uses the built-in `dev/fmail-stub`, so FMail is not required
  locally.

## Order of work

1. [Google OAuth](google-oauth.md): create both OAuth clients and store their
   credentials as Worker secrets.
2. [Infrastructure](infrastructure.md): create D1 databases and R2 buckets,
   replace placeholder IDs, set custom-domain routes, confirm email bindings.
3. [Cloudflare Access](cloudflare-access.md): configure the Access application
   and Google identity provider for staging, then replace the staging AUD
   placeholder and redeploy staging.
4. [GitLab CI/CD](gitlab-ci.md): protect `staging` and `main`, create the
   environments, and add the Cloudflare tokens, D1 IDs, and staging AUD as
   protected variables. Pushes to `staging` deploy staging automatically;
   `main` deploys production after a manual job/approval.
5. [Runbook](runbook.md): verify a release, or run migrations and deploy
   manually when the pipeline is unavailable.
6. [Checklists](checklists.md): use the pre-deploy, deployment, smoke, and
   rollback checklists for every release.

## Decisions

- [ADR 0008 — Assignment email deliveries via FMail RPC](../adr/0008-assignment-email-deliveries.md)
- [ADR 0007 — Gift budget rules and participant wishlists](../adr/0007-gift-rules-and-wishlists.md)
- [ADR 0006 — Provider-neutral authentication structure](../adr/0006-provider-neutral-auth.md)
- [ADR 0005 — Cloudflare Access in front of staging, with Worker JWT verification](../adr/0005-cloudflare-access-staging.md)
- [ADR 0001 — Unified Worker with static assets](../adr/0001-unified-worker-static-assets.md)
- [Brand identity — Papel & Surpresa](../brand.md)
- [Operations and deployment](../operations.md)
