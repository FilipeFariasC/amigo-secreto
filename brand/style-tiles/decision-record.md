# Style tile decision record

Status: approved
Decision: selected `editorial-calmo-r4`

Owner: Filipe Farias Chagas
Decision date: 2026-12-18

## Context

- Problem: the Papel & Surpresa identity is implemented but has no formal
  brand package or owner review, and no alternative direction had been
  explored against real inspiration material.
- Audience: groups organizing a private gift exchange.
- Authorized by: Filipe Farias Chagas (owner).
- Constraints: the implemented identity stays in the product until the owner
  selects a direction. Exploration values are not promoted into tokens or the
  product before that decision.

## Options considered

- `papel-surpresa` - the implemented warm paper-and-wax direction, in review.
- `festa-colorida` - saturated illustrated celebration, warm and playful.
- `editorial-calmo` - sparse type-led editorial layout with one highlight.
- `editorial-calmo-r1` to `r5` - five revisions of `editorial-calmo` that
  isolate typography and the brick action color (tight grotesk, serif display,
  mono labels, legibility-first, and an ink action with brick reserved for
  attention). The `#F3EDA0` highlight is fixed across them.
- `noite-de-encontro` - cozy evening gathering on a plum night canvas.
- `traco-de-amizade` - hand-drawn line direction with two spot colors.
- `carimbo-postal` - postal stamps, postmarks, and perforations.

The template tiles `01-clarity-first`, `02-editorial-warmth`, and
`03-technical-precision` were removed on 2026-12-18 at the owner's request.
They were format references, never candidates. The removal is recorded here so
it is not silent, and the brand validator's required-file list was updated
accordingly.

## Evidence

- Source: `docs/brand.md` and `src/styles.css` for the implemented identity;
  `../inspiration/index.json` for the reference set (26 images: 5 generated
  with Gemini, 18 Dribbble files, 3 Siteinspire captures; one file still needs
  a source link).
- Reviewers: owner review pending for every tile.
- Checks run: contrast pairings computed per tile (WCAG 2.x formula); palette
  drift test in `tests/unit/brand-package.test.ts`.
- Not verified: forced colors, full keyboard audit, RTL, dark mode for the
  light tiles, touch equivalents for hover interactions.

## Decision

Selected: `editorial-calmo-r4` (legibility first).

Rationale: the owner approved R4 as the default identity on 2026-12-18, with a
4px hairline radius and the derived semantic colors accepted as proposed. The
single Atkinson Hyperlegible Next family prioritizes legibility, and the
vermilion action keeps the editorial direction warm. The `#F3EDA0` highlight
stays fixed. See ADR 0012.

Rejected directions and reasons:

- `papel-surpresa` - rejected as the default identity; kept as history. Its
  warm craft language was superseded by the owner's R4 decision.

## Promotion plan

- Design rationale: `../design/visual-intent.md`
- Tokens: `../tokens/` and `../semantics/`
- Assets: `../assets/manifest.json`
- Voice and copy: `../voice-and-tone/`
- SEO and social: `../seo/`

## Risks and follow-up

- Residual risk: the package could drift from the implemented CSS if not
  regenerated; the drift test guards the palette and assets.
- Residual risk: exploration tiles reference third-party images that are
  reference-only and must never be shipped as assets.
- Owner: Filipe Farias Chagas.
- Review date: pending.
