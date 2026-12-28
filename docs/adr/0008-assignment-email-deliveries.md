# ADR 0008 — Assignment email deliveries via FMail RPC

- Status: accepted
- Date: 2026-12-15
- Amended by: ADR 0018 (event confirmation defers delivery rows and sending until confirmation)

## Context

After a draw, every participant needs the name of the person they will gift.
The app already has an FMail Worker per environment exposing a
Service Binding RPC method `sendEmail(input)` with an explicit idempotency and
retry contract. Email delivery can fail, be delayed, or return an ambiguous
result; the draw itself must stay authoritative and must not expose the full
assignment map or wishlists by email.

## Decision

- Add `assignment_email_deliveries` (migration 0004), one outbox row per
  assignment, inserted in the same atomic D1 batch as the draw, assignments,
  and status change. The initial idempotency key is
  `assignment-email:<assignment-id>:1`.
- After commit, schedule delivery with `executionCtx.waitUntil`. Email failure
  never rolls back or blocks the draw. Missing `EMAIL` binding or `EMAIL_FROM`
  leaves deliveries pending.
- Define the FMail binding contract locally (`worker/email/fmail-contract.ts`),
  mirroring FMail contract v1.3.0 `SendEmailRequest`/`SendEmailResult`; call
  `env.EMAIL.sendEmail(...)` via Service Binding RPC. Both invitation and
  assignment emails are direct `contentType: 'text/html'` branded messages
  built by the app with table layout, inline styles, the Papel & Surpresa
  palette, and HTML-escaped dynamic values. No stored template is used.
- Sender is the `EMAIL_FROM` secret with display name `Amigo Secreto`.
  `EMAIL_FROM` must match FMail `ALLOWED_SENDERS`, and the app Worker must be
  allowlisted as an FMail RPC consumer.
- Assignment messages contain only the giver's name, event title, the giver's
  own assigned recipient name, event link, and event date/time. The receiver
  name stays out of the subject; wishlists and the full map are never sent.
  Logs contain only status/errorCode/requestId, never addresses, names,
  subjects, or bodies.
- Map FMail results without parsing message text:
  - `SENT` → `sent`, including duplicates;
  - `PENDING` → `pending`, retry with same key and capped exponential backoff;
  - transport exception → `pending` (same key), parked as `unknown` after the
    retry limit;
  - `FAILED`/`ERROR` → `failed`; deliberate manual retry allocates a new attempt
    key (`:2`, `:3`, …);
  - `UNKNOWN` → `unknown`; no auto-retry; manual retry reuses the same key and
    payload.
- Retry paths: the production cron retries due pending deliveries; an
  organizer-only API endpoint
  `POST /api/events/:eventId/assignment-emails/retry` prepares failed/unknown/
  pending rows, attempts delivery, and returns counts only. The UI requires a
  confirmation dialog before calling it; sent rows are never resent.
- Event detail exposes an organizer-only `assignmentEmails` summary
  (total/pending/sent/failed/unknown). Event purge deletes delivery rows;
  archive snapshots v2 do not include delivery metadata.

## Consequences

- Draw remains complete even when email is misconfigured or FMail is down;
  operators/ organizers can recover via cron or manual retry without
  regenerating the draw.
- Retry safety depends on stable keys and FMail deduplication. Pending rows must
  reuse their key; failed/error attempts deliberately generate a new key.
- Branded HTML messages keep the visual identity and remove the old
  `secret-santa-invitation` template dependency. The app owns the markup and
  must escape every dynamic value; FMail does not sanitize caller markup. Emails
  use inline styles/table layout and no external images or tracking pixels.
- Real delivery, allowlists, quotas (staging 20/month, production 300/month by
  default), and provider retention are verified in staging; local tests use a
  fake FMail binding.
- The outbox table stores no email addresses or names; only status, keys,
  counters, timestamps, and error codes.
