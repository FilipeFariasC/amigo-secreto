# ADR 0012 - Editorial calm R4 as the default identity

- Status: accepted
- Date: 2026-12-18
- Supersedes: ADR 0011, identity clause ("formalize the existing identity; no
  visual direction changes")

## Context

ADR 0011 packaged the implemented Papel & Surpresa identity without changing it.
Inspiration material then arrived (friendship illustration, gift-exchange art,
and editorial site captures), and five exploration directions plus five
typography/action revisions of `editorial-calmo` were evaluated.

The owner, Filipe Farias Chagas, approved `editorial-calm R4` as the default
identity on 2026-12-18, with a 4px hairline radius and the derived semantic
colors accepted as proposed.

## Decision

- Adopt R4: Atkinson Hyperlegible Next for display, body, and labels; canvas
  `#F7F5F0`, ink `#242429`, vermilion action `#B5361F`, highlight `#F3EDA0`;
  hairlines and a 4px card/control radius.
- Keep the owner's pixel-art logo as the mark; do not redraw it.
- Restyle the supporting illustrations to the ink system and remove the dashed
  gift-tag borders, paper grain, radial glows, and hover rotation.
- Move the transactional emails to the same palette and hairline treatment.
- Mark `papel-surpresa` as rejected (kept as history); other tiles remain
  provisional alternatives.
- Keep `docs/brand.md` and `src/styles.css` authoritative; they now describe R4,
  and `brand/` mirrors them.

## Consequences

- The brand package tokens, semantics, examples, and drift test follow R4.
- R4's open questions (forced colors, full keyboard audit, long pt-BR display
  lines, focus contrast on ink surfaces) must be closed during implementation.
- Rejected and alternative tiles remain in `brand/style-tiles/` for future
  review; nothing else is promoted without a new owner decision.
