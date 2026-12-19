# ADR 0011 — Structured brand specification package

- Status: accepted
- Date: 2026-12-18

## Context

The Papel & Surpresa identity lives in prose (`docs/brand.md`) and CSS custom
properties (`src/styles.css`), with assets in `public/brand/`. There was no
machine-readable brand record, no asset provenance manifest, and no place to
index inspiration material for future exploration. Agents and humans had to
re-derive token names and rules from the stylesheet.

## Decision

- Add `brand/`, structured after the brand-identity skill's specification
  package: manifest, design intent, identity metadata, tokens, semantics,
  assets, voice, examples, SEO, and schemas.
- Formalize the **existing** identity. No visual direction changes, and no
  competing style tiles are created. The template's illustrative tiles are kept
  only as format references; `papel-surpresa` is the single tile in review.
- Keep `docs/brand.md` and `src/styles.css` authoritative until the owner
  approves the package. The package status stays `provisional`.
- Copy the approved brand files into `brand/assets/` with checksums, and keep
  `public/brand/` and `public/fonts/` as the delivery copies. A unit test guards
  palette drift and asset equality.
- Track only a manifest for inspiration material (`brand/inspiration/index.json`);
  image files are git-ignored because third-party references may not be
  redistributable.
- Record the owner as Filipe Farias Chagas.

## Consequences

- Token names and rules become reviewable in one place without changing the UI.
- The package can drift from the implementation; the drift test and the
  validator mitigate it, but the owner must still review changes.
- Inspiration can be collected locally without committing unlicensed files.
- Approval (and `--require-approved` validation) remains a future owner action.
