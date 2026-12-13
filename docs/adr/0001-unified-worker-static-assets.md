# ADR 0001 — One Worker with static assets instead of Pages + Functions

- Status: accepted
- Date: 2026-12-13

## Context

The earlier plan suggested Cloudflare Pages with Pages Functions. The project is
a small greenfield SPA plus a JSON API, needs D1, R2, a cron trigger and service
bindings to environment-specific email Workers, and must be testable offline.

## Decision

Ship one Worker that serves the Vite build through the static-assets binding and
handles `/api/*` with `run_worker_first`. Use `wrangler.jsonc` environments for
staging and production.

## Consequences

- One deployable unit, one compatibility date, one binding configuration.
- `vitest` + `@cloudflare/vitest-plugin` can exercise the real Worker, D1 and R2
  locally, including the SPA routing setup.
- Service bindings and cron live in the same config as the app.
- Deviates from the Pages recommendation in the planning phase; documented here
  to avoid silent drift.
- SPA routing relies on `not_found_handling: "single-page-application"`; API
  paths are excluded from asset-first handling.

## Alternatives

- Pages + Functions: more moving parts and a second routing model without a
  current requirement (SSR, previews per branch).
- Separate frontend and API deployments: unnecessary network hop and CORS
  surface for a small same-origin app.
