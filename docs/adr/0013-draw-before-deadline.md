# ADR 0013 - Draw before the invitation deadline

- Status: accepted
- Date: 2026-12-19
- Supersedes: ADR 0003, draw eligibility clause ("deadline passed")
- Amended by: ADR 0018 (event confirmation, deferred emails, post-draw personal invitations)

## Context

ADR 0003 required the invitation deadline to pass before names could be drawn.
The owner observed that a group that already has enough confirmed participants
should not have to wait for the deadline to run the draw, and approved removing
that gate on 2026-12-19.

## Decision

- Draw eligibility is `collecting` with at least three accepted participants;
  the invitation deadline is no longer required.
- Drawing remains single-use and irreversible per event.
- Drawing revokes every unused invitation of the event in the same D1 batch
  (`revoke_reason = 'event_drawn'`), so a late link cannot add or reactivate a
  participant after assignments exist.
- The deadline keeps its role for invitations: links expire at it, and the
  event page still shows whether it has passed.
- `deadline_not_reached` is removed from the draw blocker contract.

## Consequences

- Organizers can close an event early once the group is complete.
- Invitations pending at draw time appear as revoked instead of pending.
- Pending invitations at draw time no longer linger until expiry.
- Tests and docs move from "blocked before deadline" to "allowed before
  deadline, invitations revoked".
