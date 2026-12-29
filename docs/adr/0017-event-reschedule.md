# ADR 0017 - Event rescheduling

- Status: accepted
- Date: 2026-12-28
- Relates: ADR 0003 (invitations and draw), ADR 0009 (open invites and email
  resend), ADR 0013 (draw before deadline), ADR 0015 (event cancellation),
  ADR 0016 (participant exit and redraw)

## Context

The event timezone, event start, and invitation deadline were fixed at
creation. An organizer who entered a wrong date or changed plans had to live
with a wrong deadline, or cancel the event. Invitations also store a copy of
the deadline in `invitations.expires_at`, so changing only the event row would
leave existing links on the old expiry.

## Decision

- **New endpoint `POST /api/events/:eventId/reschedule`.** Organizer-only and
  allowed only while the event is collecting (not cancelled). The body is the
  full schedule snapshot `{ timezone, startsAtLocal, deadlineLocal }` and the
  response is `{ event: EventDetail }`.
- **Same time rules as creation.** Local wall times are interpreted in the
  submitted IANA timezone. DST gaps and invalid calendars are rejected
  (`invalid_datetime`), the deadline must be before the start
  (`deadline_after_event`), the new event start must be in the future
  (`starts_at_in_past`), and a changed deadline must be in the future
  (`deadline_in_past`). An unchanged past deadline is accepted on a start-only
  reschedule because it is still before the new start.
- **Lifecycle guards.** `drawing`/`drawn` return `409 reschedule_closed`;
  cancelled events return `409 event_cancelled`; archived events return `410
event_archived`. Submitting the current schedule is a no-op (`200`, no
  write).
- **Pending invitations follow a changed deadline.** In the same guarded D1
  batch as the event update, every invitation with `consumed_at IS NULL AND
revoked_at IS NULL` gets `expires_at = new deadline`, including links already
  expired by time: extending revives pending links, shortening moves them
  earlier. Consumed and revoked invitations never change. New invitations read
  `expires_at` from the event row in the same statement, so a concurrent
  reschedule cannot leave a stale expiry.
- **No emails.** The reschedule sends no email and does not create
  notification or assignment delivery rows. The organizer UI states that
  pending links follow the new deadline and that no email is sent.
- **Guarded and atomic.** The event update is conditional on `status =
'collecting' AND cancelled_at IS NULL`; a concurrent draw or cancellation
  makes the whole batch a no-op and returns a typed conflict.
- **Permission flag.** `EventDetail.permissions.canReschedule` is true only for
  the organizer of a collecting event.
- **No schema migration.** The existing `events.timezone`, `events.starts_at`,
  `events.invitation_deadline`, `events.updated_at`, and
  `invitations.expires_at` columns are reused. The previous schedule is
  overwritten and not retained.

## Consequences

- Rollback is safe: older Workers read the same columns and ignore the new
  endpoint and permission flag.
- Extending a passed deadline can make previously expired pending bearer links
  usable again. Only unconsumed, unrevoked links are affected; consumed and
  revoked links stay terminal.
- Participants and invitees receive no notice of a new date or deadline because
  no email is sent; the organizer must share it.
- There is no audit history of previous schedules, keeping retention and
  personal-data surface unchanged.
