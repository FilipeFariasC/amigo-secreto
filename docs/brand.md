# Brand identity - editorial calm

Owner: Filipe Farias Chagas

The structured brand specification lives in [`brand/`](../brand/README.md)
(tokens, semantics, assets, voice, SEO, style tiles, and an inspiration
manifest). The owner approved the editorial calm R4 direction in
[ADR 0012](adr/0012-editorial-calm-r4-default.md); this document and
`src/styles.css` remain authoritative for what is implemented.

## Core idea

Calm, legible anticipation: one editorial statement, a paper canvas, ink
rules, and a single vermilion action. Warmth comes from the human voice and the
gift ritual, not from ornament. The product name is always **Amigo Secreto**;
"Secret Santa" is only a game reference in explanatory copy.

Brand line: **“O segredo fica entre a gente.”**

Footer line: **`Amigo Secreto · amizade é tudo · © 2026 Filipe Farias Chagas`**

## Color system

| Role      | Token         | Value     | Usage                                           |
| --------- | ------------- | --------- | ----------------------------------------------- |
| Canvas    | `--canvas`    | `#F7F5F0` | Page canvas, cards, quiet surfaces              |
| Ink       | `--ink`       | `#242429` | Text, headings, hairline rules, strong surfaces |
| Vermilion | `--action`    | `#B5361F` | Primary action and attention                    |
| Highlight | `--highlight` | `#F3EDA0` | Selection and editorial emphasis                |

Derived tints and status colors (`--canvas-soft`, `--canvas-deep`,
`--action-strong`, `--success-tint`, `--danger-tint`, `--warning-tint`) live in
`src/styles.css` as tokens and are not used as ad-hoc values in components.

Verified contrast pairings (WCAG 2.x formula):

- Ink on canvas: **14.18:1**
- White on vermilion: **5.98:1**
- Vermilion on canvas: **5.49:1**
- Ink on highlight: **12.82:1**
- Muted `#66666B` on canvas: **5.24:1**
- Ink on vermilion: **2.58:1** - never used for text or essential UI
  boundaries; vermilion fills always carry white labels.

Status is never communicated by color alone: badges and alerts always include
text and an icon or label.

## Typography

- **Display, body, and controls:** Atkinson Hyperlegible Next (SIL Open Font
  License 1.1), self-hosted latin subsets at
  `public/fonts/atkinson-hyperlegible-next-latin-400.woff2` and `-700.woff2`,
  with `font-display: swap`. License texts live in
  `brand/assets/fonts/licenses/`.
- Only weights 400 and 700 are bundled; intermediate weights are not used.
- **Codes and data:** native monospace stack (`--font-mono`) for invitation
  tokens and revealed names.
- No runtime request to Google Fonts; the `font-src 'self'` CSP remains intact.

## Shapes and imagery

- Cards and controls: **4px** radius (`--radius-card`, `--radius-control`);
  badges remain pills.
- Hairline borders in ink at low opacity. No dashed gift-tag borders, no paper
  grain, no radial glows, and no hover rotation.
- Main logo: the user-supplied pixel-art **amigo secreto** artwork, used
  unchanged as the primary logo in the header, login page, footer, and favicon
  (`public/brand/amigo-secreto-logo.png` and the optimized `.webp`). Do not
  redraw, recolor, or crop it; the artwork stays centered on a square 1:1
  canvas. The brand name text beside it provides the accessible name, so the
  image is decorative (`alt=""`).
- Supporting illustrations: `public/brand/{envelope,box,tag}.svg` - line art
  recolored to ink, canvas, and vermilion. All SVGs have a `viewBox`, no
  scripts, no external references, and decorative `alt=""` usage.
- Home hero banner: `public/brand/hero-banner-full.webp` (1152px) and
  `hero-banner-960.webp`, exported from owner-generated art and shown
  full-bleed above the hero copy with a capped height. Provenance and the
  owner's approval are recorded in `brand/assets/manifest.json` and
  `brand/inspiration/index.json`.
- Hero banner candidates: `brand/assets/hero/banner-candidate-{1..5}.webp`
  are owner-supplied illustrations kept tracked but unapproved (no
  `public/` delivery copy, no manifest entry) until the owner picks one;
  the pick then becomes the home hero with full provenance, and the
  others are deleted. Their origin is recorded in
  `brand/inspiration/index.json`.

## Motion

- Page/content fades: ~160ms (`page-fade`).
- Envelope opening / match reveal: ~340ms (`envelope-open`) on the assignment
  card after the user activates “Abrir meu amigo secreto”.
- No autoplay loops, parallax, or motion that blocks interaction.
- `prefers-reduced-motion: reduce` removes all animation/transition durations
  and hover transforms; revealed content appears immediately.
- The sealed state never exposes the recipient name until the user opens it.

## Voice and microcopy

Voice is warm and conspiratorial, but errors, destructive confirmations, and
legal text stay direct and recovery-oriented.

| Moment              | Copy                                                                             |
| ------------------- | -------------------------------------------------------------------------------- |
| Start               | **Começar um Amigo Secreto**                                                     |
| Dashboard CTA       | **Criar um Amigo Secreto**                                                       |
| Open assignment     | **Abrir meu amigo secreto**                                                      |
| Secret confirmation | **O segredo fica entre a gente.**                                                |
| Wishlist action     | **Deixar uma pista**                                                             |
| Wishlist saved      | **Pista guardada.**                                                              |
| Spending rules      | **Regras do presente**                                                           |
| Email retry         | **Verificar e reenviar e-mails** (confirmation required; sent rows never resent) |
| First gifter picker | **Quem começa a presentear?** / **Escolher a primeira pessoa**                   |
| Empty dashboard     | **Nenhum evento ainda**                                                          |

One term per concept: evento, participante, organizador, convite, sorteio,
pista, faixa de valores. Server/API messages remain English; UI copy is pt-BR.

Event forms are intentionally lean: the budget shows only minimum/maximum
fields (no enable checkbox), and helper paragraphs are omitted from event
creation, budget, and reveal settings. Leave-and-clear rules: both budget fields
blank means no budget; a maximum with a blank minimum starts at zero.

## Email identity

Invitation and assignment emails are HTML documents sent through FMail RPC. The
markup is owned by this app (`worker/email/messages.ts`): table-based layout,
inline styles, 600px content width, canvas background (`#F7F5F0`), ink header
(`#242429`) with a vermilion accent border (`#B5361F`), Atkinson Hyperlegible
Next with a system sans-serif fallback, hairline highlight blocks, and the
`amigo secreto` wordmark plus `amizade é tudo` tagline and copyright footer. The
logo image is not embedded in email to avoid blocking external images and
tracking pixels. Every dynamic value is escaped before insertion (`escapeHtml`);
FMail does not sanitize caller HTML. Subjects omit the assigned recipient's
name and contain no control characters.

## Public and private surfaces

- Public SPA routes: `/` (landing, HTTP-cached for 5 minutes with
  `must-revalidate`), `/privacy`, `/terms`, `/login`.
- Private routes: `/dashboard`, `/events/new`, `/events/:eventId`, `/invite/:token`
  (authentication required; invitation links return to confirmation after login).
- On staging, every route still sits behind Cloudflare Access; "public" means
  public to authenticated Access reviewers. Production has no Access layer.
- Legal pages expose no application data and use the same canvas/card identity.

## Accessibility and ownership

- WCAG 2.2 AA baseline: semantic landmarks, visible focus, 44px touch targets,
  320px reflow, 200% zoom, keyboard operation, accessible name for meaningful
  icons (decorative art is `aria-hidden`).
- Pre-delivery checks: `npm run check`, local `/`, `/privacy`, `/terms`,
  `/dashboard`, private redirect, and `tests/unit/brand.test.ts`.
- Open items from the R4 tile: forced-colors mode, full keyboard audit, long
  pt-BR display lines, and focus contrast on ink surfaces.
- Rollback: revert the brand CSS/assets/components; no schema or data changes
  are involved in the visual layer.
