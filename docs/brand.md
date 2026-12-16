# Brand identity — Papel & Surpresa

Owner: `<brand-owner>`

This is the source of truth for **Amigo Secreto**'s visual and verbal identity. The
system is provisional in the sense that it was created for this product and has
no external brand book; this document and `src/styles.css` are authoritative.

## Core idea

Warm, handcrafted anticipation: kraft paper, gift tags, wax seals, and the
moment before opening a sealed envelope. The product name is always **Amigo
Secreto**; "Secret Santa" is only a game reference in explanatory copy.

Brand line: **“O segredo fica entre a gente.”**

## Color system

| Role   | Token          | Value     | Share | Usage                                                        |
| ------ | -------------- | --------- | ----- | ------------------------------------------------------------ |
| Paper  | `--paper-50`   | `#FAF6F0` | 60%   | Page canvas, cards, tags, negative space                     |
| Forest | `--forest-900` | `#1B3B2B` | 30%   | Text, headings, line illustrations, budget/wishlist surfaces |
| Wax    | `--wax-600`    | `#C83E37` | 10%   | Primary action, seals, focus details, small highlights       |

The 60/30/10 split is visual weight, not a literal pixel budget. Derived tints
(`--paper-100`, `--paper-200`, `--forest-700`, `--forest-100`, `--wax-100`,
`--gold-*`) live in `src/styles.css` as tokens and are not used as ad-hoc values
in components.

Verified contrast pairings:

- Forest on paper: **11.43:1**
- White on wax: **5.00:1**
- Wax on paper: **4.64:1**
- Wax on forest: **2.46:1** — never used for text or essential UI boundaries.

The forest surface uses paper-colored text and buttons; primary wax buttons are
reserved for paper surfaces. Status is never communicated by color alone: badges
and alerts always include text.

## Typography

- **Display:** Fraunces (variable, weights 600–700), self-hosted latin subset at
  `public/fonts/fraunces-latin.woff2` with `font-display: swap`. License:
  `public/fonts/OFL.txt` (SIL Open Font License 1.1).
- **Body and controls:** native system sans-serif stack (`--font-body`), no
  extra font download.
- **Gift-tag labels:** native monospace stack (`--font-mono`) for the revealed
  recipient name and invitation tokens.
- No runtime request to Google Fonts; the `font-src 'self'` CSP remains intact.

## Shapes, texture, and imagery

- Cards: **12px** radius (`--radius-card`), hairline forest borders, soft shadow.
- Controls: **10px** radius (`--radius-control`); badges remain pills.
- Dashed "gift tag" borders are applied selectively: hero envelope, step cards,
  invitation confirmation, assignment reveal, empty states, and legal/gift
  metadata. They are not applied to every card.
- Paper grain: `public/brand/paper-grain.svg` repeated behind the page at low
  opacity; it must never reduce text contrast.
- Illustration set: `public/brand/{mark,envelope,box,tag}.svg` — hand-drawn
  forest line art, kraft paper fills, and wax-seal accents. All SVGs have a
  `viewBox`, no scripts, no external references, and decorative `alt=""` usage.
- Favicon: `/brand/mark.svg`.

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

| Moment              | Copy                              |
| ------------------- | --------------------------------- |
| Start               | **Começar um Amigo Secreto**      |
| Dashboard CTA       | **Criar um Amigo Secreto**        |
| Open assignment     | **Abrir meu amigo secreto**       |
| Secret confirmation | **O segredo fica entre a gente.** |
| Wishlist action     | **Deixar uma pista**              |
| Wishlist saved      | **Pista guardada.**               |
| Spending rules      | **Regras do presente**            |
| Empty dashboard     | **Nenhum evento ainda**           |

One term per concept: evento, participante, organizador, convite, sorteio,
pista, faixa de valores. Server/API messages remain English; UI copy is pt-BR.

## Public and private surfaces

- Public SPA routes: `/` (landing), `/privacidade`, `/termos`, `/login`.
- Private routes: `/painel`, `/events/new`, `/events/:eventId`, `/invite/:token`
  (authentication required; invitation links return to confirmation after login).
- On staging, every route still sits behind Cloudflare Access; "public" means
  public to authenticated Access reviewers. Production has no Access layer.
- Legal pages expose no application data and use the same paper/card identity.

## Accessibility and ownership

- WCAG 2.2 AA baseline: semantic landmarks, visible focus, 44px touch targets,
  320px reflow, 200% zoom, keyboard operation, accessible name for meaningful
  icons (decorative art is `aria-hidden`).
- Pre-delivery checks: `npm run check`, local `/`, `/privacidade`, `/termos`,
  `/painel`, private redirect, and `tests/unit/brand.test.ts`.
- Rollback: revert the brand CSS/assets/components; no schema or data changes
  are involved in the visual layer.
