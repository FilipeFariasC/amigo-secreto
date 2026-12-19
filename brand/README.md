# Brand specification package

This directory is the brand specification for **Amigo Secreto**, the product
carrying the **Papel & Surpresa** identity. It packages brand intent, identity
metadata, tokens, semantics, assets, voice, examples, SEO metadata, and
inspiration provenance for humans and AI agents.

## What this is

- A **structure** for the existing identity, not a new brand.
- **Provisional** until the brand owner reviews and approves it.
- A **human guide** for designers, developers, writers, and reviewers.
- An **AI contract** for agents that create or modify brand-dependent work.

## Authority

`docs/brand.md` and `src/styles.css` are the implemented source of truth. This
package mirrors them; when they disagree, the implemented source wins and this
package is corrected. Nothing here is an official brand specification until the
owner approves it.

## Read order

1. `manifest.json` — status, owner, sources, generated outputs.
2. `style-tiles/` — visual directions; only when exploring or deciding.
3. `design/` — visual intent and rules.
4. `identity/` — brand and organization metadata.
5. `tokens/` — raw palette, typography, themes.
6. `semantics/` — intent and role aliases, states, component overrides.
7. `assets/` — approved files, provenance, license, checksums.
8. `voice-and-tone/` — voice, tone matrix, terminology, microcopy.
9. `examples/` — concrete implementations.
10. `seo/` — page and structured-data metadata.
11. `inspiration/` — reference photos and links (manifest only by default).

## Status model

| Status        | Meaning                                                           |
| ------------- | ----------------------------------------------------------------- |
| `provisional` | Draft; placeholders allowed; not an official source.              |
| `approved`    | Owner-reviewed; required for release; no unresolved placeholders. |
| `deprecated`  | Kept only for migration and history.                              |

## Editing rules

- Edit **source** files, not generated files.
- Use IDs and references; do not duplicate values across topics.
- Add provenance, license, and approval for every asset.
- Inspiration images are reference material, never approved brand assets.
- Keep secrets, personal data, and unlicensed assets out of this directory.
- Validate before handoff (requires python3 and the brand-identity skill):

  ```sh
  sh "$HOME/.config/opencode/skills/brand-identity/scripts/validate-brand.sh" brand
  sh "$HOME/.config/opencode/skills/brand-identity/scripts/validate-brand.sh" brand --require-approved
  ```

  The second command is expected to fail while the package is provisional.

## Generated outputs

`identity/schema-org.jsonld` is marked generated from `identity/organization.json`
and `identity/brand.json`. No generator is wired yet; the drift test
`tests/unit/brand-package.test.ts` fails when the file no longer matches its
sources, so edit the sources and update the output together.

## Local assets and delivery

`assets/` holds the package copies of the approved brand files. The app serves
its own copies from `public/brand/` and `public/fonts/`; the drift test verifies
they stay byte-identical to this package.

## Topic map

| Topic             | Purpose                                                          |
| ----------------- | ---------------------------------------------------------------- |
| `style-tiles/`    | Visual directions and decision evidence before brand commitment. |
| `design/`         | Visual intent, rationale, and explicit do's and don'ts.          |
| `identity/`       | Brand metadata, canonical organization, Schema.org JSON-LD.      |
| `tokens/`         | Raw palette, typography, and themes.                             |
| `semantics/`      | Intent and role aliases, states, component tokens.               |
| `assets/`         | Approved assets with provenance, license, and checksums.         |
| `voice-and-tone/` | Voice, tone matrix, terminology, microcopy.                      |
| `examples/`       | Component, page, email, and social specimens.                    |
| `seo/`            | Page metadata templates and examples.                            |
| `inspiration/`    | Reference material index; images stay untracked by default.      |
| `schemas/`        | Offline validation schemas for the JSON files.                   |
