# ADR 0018 - Event confirmation, deferred result emails, and post-draw membership changes

- Status: accepted
- Date: 2026-12-28
- Relates: ADR 0003 (invitations and draw), ADR 0008 (assignment email
  deliveries), ADR 0013 (draw before deadline), ADR 0016 (participant exit,
  post-draw removal, lifecycle notifications), ADR 0017 (event reschedule)

## Context

The draw used to be final the moment it ran: pending invitations were revoked,
assignment emails were queued and sent immediately, and any later membership
change had to rewrite or repair the exchange inside the removal request. The
organizer had no way to add someone after the draw, no way to review the
group before the result e-mails went out, and no explicit "this is final"
step. Cancellation also did not stop pending assignment e-mails.

The product wanted:

- a deliberate confirmation step after the draw that freezes the event;
- participants to see their assignment on the site as soon as it is drawn,
  while result e-mails are only sent after confirmation;
- invitations to remain possible after the draw, while the draw is provisional;
- membership changes after the draw (join, exit, removal) to leave the draw
  awaiting an explicit organizer redraw or repair instead of auto-rewriting it;
- cancellation to always suppress pending assignment e-mails.

## Decision

- **`confirmed` is a derived status stored as `events.confirmed_at`.**
  Migration `0013_event_confirmation.sql` adds the nullable column and backfills
  every existing `drawn` row with `COALESCE(drawn_at, updated_at, created_at)`,
  so existing assignments and pending deliveries keep working. The CHECK-
  constrained `events.status` column is unchanged (raw status stays `drawn`).
  Effective status precedence is `cancelled > archived > confirmed > raw status`
  (`worker/domain/eventLifecycle.ts`).
- **Confirmation is organizer-only and irreversible.**
  `POST /api/events/:eventId/confirm` is allowed only from a provisional draw
  (raw `drawn`, `confirmed_at` null, not cancelled, not archived) whose current
  assignments form one valid single cycle over the current accepted
  participants. In one guarded D1 batch it sets `confirmed_at`, revokes active
  invitations with reason `event_confirmed`, and creates one pending
  `assignment_email_deliveries` row per current assignment with the existing
  key `assignment-email:<assignmentId>:1`. Delivery is attempted with
  `waitUntil` after the commit; failures never roll back confirmation. Repeating
  confirmation returns `200` without new rows or e-mails. No confirmation e-mail
  is sent. Errors: `409 confirmation_not_available`,
  `409 assignment_structure_stale`, `409 event_cancelled`, `410 event_archived`,
  `403 organizer_only`, `404 event_not_found`.
- **Assignments stay visible; only emails wait.** `myAssignment`,
  `GET /api/events/:eventId/assignment`, the organizer map (when enabled), and
  `assignments` are exposed for both `drawn` and `confirmed`. Assignment e-mail
  delivery rows are created at confirmation, not at draw.
- **Assignment e-mails are gated on confirmation and cancellation.** The draw no
  longer creates or attempts delivery rows. `listDueAssignmentEmails`,
  `claimAssignmentEmail`, and `prepareAssignmentEmailsForRetry` require
  `confirmed_at IS NOT NULL AND cancelled_at IS NULL`. The manual retry endpoint
  returns `409 confirmation_not_available` before confirmation. Cancellation
  marks pending assignment deliveries `failed` with
  `last_error_code = 'EVENT_CANCELLED'` in the same batch as `cancelled_at`; due
  queries and the claim also filter `cancelled_at IS NULL` as defense in depth.
- **Minimum four participants gates drawing only.** `MIN_PARTICIPANTS` and
  `MIN_DRAW_PARTICIPANTS` become `4` (organizer included). Fewer than four
  accepted participants keep the event `collecting` and block initial draw and
  redraw (`409 not_enough_participants`). Removal and exit are not blocked by
  the minimum. Confirmation does not require a fresh count check.
- **Roster changes make the draw stale.** Any join/reactivation, exit, or
  removal after the draw leaves the current assignments no longer covering the
  accepted participants (`EventDetail.assignmentsStale`). Confirmation then
  returns `409 assignment_structure_stale`; no emails are sent until the
  structure is resolved. Reads keep returning the last assignment until the
  organizer resolves it.
- **Explicit resolution.**
  `POST /api/events/:eventId/draw/resolve` with `{ "strategy": "redraw" |
"repair" }` replaces the provisional draw atomically while keeping it
  provisional: `redraw` needs at least four accepted participants and runs
  Sattolo again; `repair` reconnects the existing cycle past removed
  participants and is rejected with `409 repair_not_possible` when anyone joined
  after the draw. A resolution bumps `draw.revision`, records metadata in
  `draw_revisions`, creates no assignment e-mails, and is guarded by the draw
  revision/transition and accepted count (`409 draw_changed` on a stale race).
- **Post-draw invitations are personal only.** While the draw is provisional
  (raw `drawn`, not confirmed, not cancelled) and `now < events.starts_at`, the
  organizer may create personal invitations; open links are rejected. Their
  expiry is `events.starts_at` (not `invitation_deadline`, which may already
  have passed). Rotation and resend follow the same window. Acceptance (new or
  reactivated removed member) is allowed while provisional and marks the
  structure stale; no assignment e-mail is sent. The initial draw still revokes
  pre-draw pending invitations (`event_drawn`); confirmation revokes remaining
  active invitations (`event_confirmed`).
- **Batch removal strategy is optional after the draw.** With `strategy`
  (`redraw` or `repair`) removal and rewrite commit atomically, with the same
  guards as resolution. Without a strategy only memberships are removed and the
  draw becomes stale. Single-participant removal and participant exit are also
  allowed while the draw is provisional and follow the same staleness rule.
- **A confirmed event is frozen.** Settings, reschedule, invitation
  create/rotate/resend/revoke, removal, exit, redraw/resolve, and another draw
  are rejected with their existing or new typed conflicts. Wishlist edits,
  assignment-email retry, cancellation, and archive/retention remain available.
  New permissions in `EventDetail.permissions`: `canConfirm`,
  `canResolveAssignments`, `canRepairAssignments`; new fields `confirmedAt` and
  `assignmentsStale`.
- **Archive snapshot version 4.** `worker/archive/snapshot.ts` bumps
  `schemaVersion` from 3 to 4 and includes `event.confirmedAt`. Purge behavior
  is unchanged.
- **Rate limits.** New per-user buckets: `draw_confirm` (20/h) and
  `draw_resolve` (10/h).

## Consequences

- An older Worker ignores `confirmed_at` and treats confirmed events as
  `drawn`: it would expose the same assignments (already visible) but would not
  enforce the freeze or the new delivery filters. Rolling back after confirmations
  exist is therefore unsafe; prefer rolling forward, as documented in
  `docs/operations.md`.
- Assignment e-mails are no longer sent at draw time. An event that is never
  confirmed never sends result e-mails; participants still see their assignment
  on the site.
- Already-sent e-mails cannot be recalled, and an FMail call already started
  before a cancellation/redraw cannot be cancelled; that residual race is
  accepted as in ADR 0016.
- Superseded assignment pairs are still deleted on redraw/repair (ADR 0016 data
  minimization is unchanged).
- Existing tests that encoded draw-time e-mails, invitation closure at draw,
  and the minimum of three were intentionally updated to the new contract.
- New legal/UI copy describes the confirmation step, the minimum of four, and
  the e-mail timing; `docs/privacy.md` and the public privacy/terms drafts were
  updated with the same last-updated date.
