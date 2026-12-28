# ADR 0016 - Participant exit, post-draw removal, and lifecycle notifications

- Status: accepted
- Date: 2026-12-20
- Relates: ADR 0003 (invitations and draw), ADR 0004 (retention),
  ADR 0008 (assignment email deliveries), ADR 0015 (event cancellation)
- Amended by: ADR 0018 (event confirmation, deferred emails, post-draw membership
  changes, minimum four at draw only)

## Context

Membership was one-way after joining: only the organizer could remove a single
participant, and only before the draw. Participants could not leave, drawn
events could not lose anyone without breaking the exchange, and cancellation
sent no notice. The product needed:

- self-exit while the event is still collecting;
- organizer removal of one or more participants, before or after the draw;
- after the draw, a choice between repairing the existing cycle and redrawing
  everyone, while preserving a valid single-cycle exchange (every survivor
  gives once, receives once, and never draws themselves);
- a minimum of three remaining participants;
- emails for exit, removal, redraw, and cancellation, without duplicating them;
- an audit trail of post-draw draw changes.

## Decision

- **Membership state stays `participants.status`.** A new nullable
  `removal_reason` (`left` or `removed_by_organizer`) distinguishes voluntary
  exit from organizer removal. Removed members lose access exactly as before;
  rejoining still requires a new invitation.
- **One current draw row per event.** `draws.event_id` remains unique. Migration
  `0012` adds `revision`, `strategy` (`initial|redraw|repair`), `updated_at`, and
  an internal `last_transition_id`. A redraw/repair increments the revision and
  rewrites the current `assignments` and `assignment_email_deliveries` rows.
  Superseded pairs are deleted; `draw_revisions` keeps only metadata (who, when,
  strategy, participant count) for audit. Keeping old pairs was rejected as
  unnecessary personal-data retention.
- **Two strategies.** `repair` is a pure function: for each survivor, follow
  the current receiver chain past removed participants until the next
  survivor. `redraw` reuses Sattolo over the survivors. Both results are
  validated as a single cycle before writing.
- **Atomic, guarded rewrite.** The rewrite is one D1 batch: bump the revision
  with a fresh transition id, record the superseded revision, delete old
  deliveries and assignments, remove memberships, insert new assignments and
  deliveries, and queue notices. Every later statement is guarded on that
  transition id, not just the revision, so a stale request that observes a
  revision advanced by another request cannot rewrite current assignments. A
  stale request returns `409 draw_changed`.
- **Minimum three.** A post-draw removal that would leave fewer than three
  accepted participants is rejected before any write; the organizer is told to
  cancel instead. Exactly three is allowed.
- **Durable notification outbox.** `notification_email_deliveries` mirrors the
  assignment outbox: opaque ids, kind, recipient user, optional subject
  participant, status, deterministic idempotency key, and retry counters.
  Addresses and names are joined only at delivery time.
  - `participant_left` -> organizer;
  - `participant_removed` -> each removed participant;
  - `event_cancelled` -> every active non-organizer participant.
    Keys are deterministic per subject, so repeated cancellation or replayed
    batches insert nothing. Delivery is attempted after the action and retried by
    the daily cron. A delivery failure never rolls back the committed action.
- **Cancellation is transition-only.** `markEventCancelled` sets `cancelled_at`
  only when it was null; repeats return 200 without queueing more notices.
  Notices are queued in the same batch, guarded on that cancellation timestamp.
- **Authorization and abuse controls.** Exit is limited to accepted
  non-organizers while collecting; removal and cancellation stay
  organizer-only. Exit and removal have per-user fixed-window limits.

## Consequences

- An assignment email already sent just before a redraw cannot be unsent; the
  recipient may briefly hold an obsolete name until the new email arrives. The
  race window is accepted and documented; new emails always use new assignment
  ids and idempotency keys.
- Superseded assignment pairs are not recoverable for audit. The revision
  metadata records that a change happened, not what it was, which is deliberate
  data minimization.
- Older Workers keep working after migration 0012: they ignore the new columns
  and outbox, and the current assignment rows are already consistent. They do
  not send queued lifecycle notices until the newer Worker is restored.
- The archive snapshot schema is unchanged; draw revisions and notification
  outbox rows are operational metadata deleted at purge.
- New email purposes and recipients are documented in
  [docs/privacy.md](../privacy.md), and operations in
  [docs/operations.md](../operations.md).
