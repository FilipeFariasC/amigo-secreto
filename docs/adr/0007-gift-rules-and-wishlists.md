# ADR 0007 — Gift budget rules and participant wishlists

- Status: accepted
- Date: 2026-12-15

## Context

Groups want to align expectations before an Amigo Secreto draw: what kind of gift
the recipient would like and how much the group intends to spend. The brand
direction also calls for forest-colored cards that frame these rules separately
from decorative brand elements. The app has no payment flow and targets a single
small group per event.

## Decision

- Add additive tables in `migrations/0003_gift_rules_and_wishlists.sql`:
  `event_budgets` (one row per event, `BRL` only, integer centavos `min_minor` /
  `max_minor`) and `participant_wishlists` (one row per participant, trimmed
  text up to 2,000 characters). Missing rows mean no budget or no hint.
- The budget is optional, defined at event creation or changed only by the
  organizer while the event is `collecting` (locked with other settings after a
  draw). `minMinor` defaults to zero; `maxMinor` must be positive and at least
  the minimum. Amounts are validated at the boundary as safe integers in
  centavos; the client parses pt-BR money input into centavos and formats with
  `Intl`.
- Event members see the budget and accepted participants' hints in event detail.
  Invitation previews expose the budget (before accepting) but never participant
  hints or participant data.
- Each accepted participant can set, update, or clear only their own hint via
  `PUT /api/events/:eventId/wishlist`. The organizer has no special permission
  to edit someone else's hint. Hints stay editable after the draw until the
  event is archived. Removed participants and non-members receive 404.
- Hints are plain text rendered by Vue text interpolation; no HTML, links,
  embeds, or third-party requests are generated from them.
- Assignment reveal uses a sealed envelope state in the UI until the user opens
  it; the authorized API response includes the recipient hint
  (`receiverWishlist`) so the giver sees the latest hint.
- Archive snapshots schema version 2 include the budget and accepted
  participants' hints; the retention purge deletes both new tables with the
  event rows.
- Public copy (`/privacidade`, `/termos`) and `docs/privacy.md` disclose these
  data uses and retention.

## Consequences

- The schema change is additive and rollback-safe; no existing column changes.
- Budget values cannot suffer floating-point rounding because they are stored
  as integer minor units. Only BRL is accepted; another currency needs an API
  and constraint change later.
- Hints are shared with the event group by design. The UI warns against
  sensitive or unnecessary personal data, and organizers remain responsible for
  lawful basis when they invite others.
- Removing a participant hides their hint from the event (queries filter
  accepted participants); the row remains until event purge, consistent with
  the existing participant row lifecycle.
