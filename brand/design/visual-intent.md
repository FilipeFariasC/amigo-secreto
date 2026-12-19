# Visual intent

> Status: provisional. Mirrors `docs/brand.md`; the owner has not formally reviewed this package.

## Purpose

Amigo Secreto should feel like warm, handcrafted anticipation: kraft paper,
gift tags, wax seals, and the moment before opening a sealed envelope. The
visual system builds trust for a private gift exchange while keeping the
mechanics (deadlines, invitations, assignments) completely legible.

## Audience and context

- Primary audience: groups of friends, family, and coworkers organizing a private Secret Santa in Brazil.
- Product or service context: a Vue SPA plus Cloudflare Worker API; pt-BR interface, English technical docs and API messages.
- Key tasks users perform: create an event, invite the group, accept an invite, set a wishlist hint, wait for the deadline, draw once, reveal the sealed assignment.
- Environments: web product UI, transactional email, social previews (planned), documents.

## Principles

1. **Clarity before decoration.** The user understands the task, state, and next action before styling becomes expressive.
2. **Consistent across touchpoints.** Layout may adapt, but identity, tone, color roles, typography, and logo treatment do not drift.
3. **Accessible by default.** WCAG 2.2 AA, visible focus, sufficient contrast, reduced motion, and color-independent meaning are constraints, not polish.
4. **Fast and resilient.** Brand assets must not break reflow, performance budgets, email clients, or offline/local workflows.
5. **Private by design.** Nothing about the visual language should suggest public broadcast where the product is intentionally private.

## Visual character

- Overall impression: warm, papery, handmade, quietly conspiratorial.
- Composition and density: generous paper negative space, card-based sections, 60/30/10 paper/forest/wax visual weight.
- Imagery approach: hand-drawn forest line art, kraft fills, wax accents, and the pixel-art wordmark.
- Motion character: short fades (about 160ms) and one deliberate envelope reveal (about 340ms); nothing loops or blocks interaction.
- Formality range: friendly and informal in pt-BR product copy; direct and formal in legal and error text.
- What the brand deliberately avoids: glossy gradients, neon, stock photography, cartoon mascots, glassmorphism, and dark-mode-only aesthetics.

## Rationale

- Palette rationale: paper is the canvas, forest carries text and strong surfaces, wax marks only primary actions and seals. Wax on forest is never used for text because it fails contrast.
- Typography rationale: Fraunces gives editorial warmth to headings; the native sans stack keeps body text fast and neutral; mono marks gift-tag data such as tokens and revealed names.
- Layout rationale: 12px cards and 10px controls with hairline forest borders read like stacked paper; dashed tag borders are reserved for envelope, invitation, reveal, empty, and legal moments.
- Imagery rationale: line art and paper grain reinforce the handmade theme without heavy assets or external hosts.
- Motion rationale: the sealed-envelope reveal is the emotional peak; everything else stays quick and respects reduced motion.

## Non-goals

- Do not treat this as a logo redesign brief unless explicitly authorized.
- Do not introduce a competing palette or typeface.
- Do not optimize aesthetics at the cost of comprehension or accessibility.

## Evidence

- Implemented source: `docs/brand.md` and `src/styles.css`.
- Contrast evidence: `tests/unit/brand.test.ts` (forest on paper 11.43:1, white on wax 5.00:1, wax on paper 4.64:1; wax on forest is 2.46:1 and never used for text).
- Owner: Filipe Farias Chagas. Formal review date: pending.
