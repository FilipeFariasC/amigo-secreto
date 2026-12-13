# ADR 0003 — Single-use invitation links and an explicit, atomic draw

- Status: accepted
- Date: 2026-12-13

## Context

Organizers invite participants with links. Links can leak or be forwarded; the
group must not be able to draw before the deadline; names must be drawn exactly
once and nobody may draw themselves. Assignment privacy is the core product
promise.

## Decision

Invitations:

- 32 random bytes, returned once; only SHA-256 hash stored.
- Expiry equals the event deadline; explicit revoke by the organizer.
- Authentication is required before preview/accept; the SPA redirects to Google
  and returns to the confirmation screen.
- Preview never consumes. Accept uses a conditional update to claim the token,
  then admits/reactivates the participant.
- Opening a link while already accepted revokes it and alerts the user.
- Removed participants can only return through a new valid invitation.

Draw:

- Eligibility: `collecting`, deadline passed, >= 3 accepted participants.
- Atomic claim (`status: collecting → drawing`), generated derangement with
  Sattolo's single cycle over participant ids, then one D1 batch inserting the
  draw, every assignment, and the `drawn` status.
- Unique constraints (`draws.event_id`, unique giver/receiver) plus the claim
  make concurrent/duplicate draws safe. A stale claim can be retaken after 60s.
- One draw per event; no re-draw. Removal and settings are locked after drawing.
- Participants see only their own assignment; the organizer map is opt-in before
  the draw and hidden by default.

## Consequences

- The draw is irreversible by design; recovery means deleting the event, which
  is deliberately not exposed.
- Invitation tokens are bearer secrets during their lifetime and appear in URL
  paths; logs must be handled accordingly.
- Any future re-draw feature needs a new state model, audit trail, and explicit
  product decision; it is not a flag away.

## Alternatives

- Shuffle-and-retry derangement: correct but less clean to prove; Sattolo gives
  a single cycle by construction.
- Durable Object per event: stronger serialization, unnecessary for the expected
  concurrency and extra operational surface.
