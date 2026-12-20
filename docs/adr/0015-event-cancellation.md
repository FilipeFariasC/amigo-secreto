# ADR 0015 - Event cancellation is a soft, terminal state

- Status: accepted
- Date: 2026-12-20
- Relates: ADR 0004 (retention), ADR 0003 (invitations and draw)

## Context

Organizers needed a way to stop an event after creating it. The product
requirements were:

- an explicit confirmation before cancelling;
- the event and its links stop working immediately;
- active invitations are revoked;
- a link holder is told the event was cancelled, not that the link is unknown;
- the dashboard distinguishes active, cancelled, and past events.

Deleting the row was rejected: the event must remain visible to its members,
links must resolve to a cancellation message, and the existing archive/purge
retention already owns final deletion.

## Decision

- **Timestamp overlay instead of a new status value.** Migration `0011` adds
  `events.cancelled_at`. The API/UI `EventStatus` gains `cancelled`, derived as
  `cancelled_at IS NOT NULL ? 'cancelled' : status` (`worker/domain/eventLifecycle.ts`).
  The `status` column has a SQLite `CHECK` constraint, and extending it would
  require rebuilding the events table referenced by every event-owned table.
  The overlay is additive, reversible, and keeps the pre-cancellation lifecycle
  value for audit.
- **Organizer-only, idempotent endpoint.** `POST /api/events/:eventId/cancel`
  requires an accepted organizer membership, is allowed for any non-archived
  event, returns the updated `EventDetail`, and repeating it is a no-op. The
  detail exposes `permissions.canCancel`.
- **Read-only afterwards.** Accepted members keep read access. Every mutation
  (settings, wishlist, invitations, rotation, resend, participant removal,
  draw, assignment-email retry) is rejected with `409 event_cancelled`;
  data-layer guards (`cancelled_at IS NULL`) also close the race with
  invitation creation and membership changes.
- **Invitations.** Active invitations (unconsumed, unrevoked) are revoked with
  reason `event_cancelled`; consumed invitations keep their state. The preview
  reports `cancelled` with precedence over revoked/expired/archived states, and
  acceptance returns `410 event_cancelled`. The immediate revocation is a
  single idempotent statement, and the scheduled handler reconciles leftovers
  for durable retry.
- **Retention unchanged.** Cancelled events follow the existing archive/purge
  lifecycle. The archive snapshot (`schemaVersion: 3`) records `cancelledAt`.
  Cancellation messaging is guaranteed while the event row exists; after purge
  the token is unknown again.
- **Notifications.** Cancellation queues one email per active non-organizer
  participant through the notification outbox; see
  [ADR 0016](0016-participant-exit-redraw-notifications.md). No in-app notice
  is sent.

## Consequences

- Older Worker versions ignore `cancelled_at`, so a rollback while cancelled
  events exist re-enables them. Roll forward or avoid rollback in that window.
- Dashboard classification is client-side over the already-authorized event
  list: cancelled wins over the date buckets (`active`/`past`), and the role
  filter uses the existing `EventSummary.role`.
- A draw racing a cancellation can still commit assignments; the cancellation
  remains authoritative for every later request.

## Amendment (2026-12-20)

The “no notifications” part is superseded by
[ADR 0016](0016-participant-exit-redraw-notifications.md): cancellation now
queues a durable email notice for every active non-organizer participant.
Repeated cancellation stays idempotent and queues nothing new. Everything else
in this ADR (timestamp overlay, read-only afterwards, invitation revocation,
retention) remains in force.
