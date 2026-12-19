# ADR 0014 - Group hints are an organizer opt-in

- Status: accepted
- Date: 2026-12-19
- Supersedes: ADR 0007, visibility clause ("Event members see ... accepted
  participants' hints in event detail")

## Context

ADR 0007 shared every accepted participant's hint with the whole event group,
and the event page listed them under "O que o grupo pediu". The owner decided
on 2026-12-19 that this browsing list should be optional: hints exist primarily
to help the person who draws you, and some organizers do not want the group
reading each other's lists.

## Decision

- Add an event setting `showGroupHints` (`events.show_group_hints`, integer
  boolean, default `0` for new events).
- The organizer sets it at creation and can toggle it from event settings while
  the event is collecting, mirroring `revealToOrganizer`.
- The event detail API sends other participants' hints only when the setting is
  on. It is enforced server-side; the UI is not the gate.
- The viewer always receives their own hint (it prefills their form), and the
  post-draw private `receiverWishlist` is never gated: it is not a group hint.
- Migration `0007` backfills existing events to `1`, so in-flight groups keep
  the visibility they already had.

## Consequences

- Default disclosure drops to the minimum for new events.
- Hints are still stored and archived as before; the flag only controls member
  disclosure.
- `docs/privacy.md`, `docs/api.md`, ADR 0007's status, and the event UI reflect
  the opt-in.
