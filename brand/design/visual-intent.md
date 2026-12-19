# Visual intent

> Status: provisional. Mirrors `docs/brand.md`; the owner approved the R4 direction (ADR 0012) and the full package review is pending.

## Purpose

Amigo Secreto should feel like calm, legible anticipation: one editorial
statement, a paper canvas, ink rules, and a single vermilion action. The visual
system builds trust for a private gift exchange while keeping the mechanics
(deadlines, invitations, assignments) completely legible.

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

- Overall impression: editorial, calm, legible, quietly conspiratorial.
- Composition and density: generous paper negative space, hairline-ruled sections, ink-dominant weight with one vermilion accent.
- Imagery approach: ink line art on paper fills with vermilion seals, and the pixel-art wordmark.
- Motion character: short fades (about 160ms) and one deliberate envelope reveal (about 340ms); nothing loops or blocks interaction.
- Formality range: friendly and informal in pt-BR product copy; direct and formal in legal and error text.
- What the brand deliberately avoids: glossy gradients, neon, stock photography, cartoon mascots, glassmorphism, decorative craft borders, and dark-mode-only aesthetics.

## Rationale

- Palette rationale: canvas is the page, ink carries text and strong surfaces, vermilion marks only primary actions and attention. Ink on vermilion is never used for text because it fails contrast (2.58:1).
- Typography rationale: Atkinson Hyperlegible Next is designed for low-vision legibility and serves display, body, and labels; mono marks tokens and revealed names.
- Layout rationale: 4px cards and controls with ink hairlines and no shadows read as flat editorial columns; the highlight marks selection and emphasis only.
- Imagery rationale: ink line art keeps the handmade theme without heavy assets or external hosts.
- Motion rationale: the sealed-envelope reveal is the emotional peak; everything else stays quick and respects reduced motion.

## Non-goals

- Do not treat this as a logo redesign brief unless explicitly authorized.
- Do not introduce a competing palette or typeface.
- Do not optimize aesthetics at the cost of comprehension or accessibility.

## Evidence

- Implemented source: `docs/brand.md` and `src/styles.css`.
- Contrast evidence: `tests/unit/brand.test.ts` (ink on canvas 14.18:1, white on vermilion 5.98:1, vermilion on canvas 5.49:1, ink on highlight 12.82:1; ink on vermilion is 2.58:1 and never used for text).
- Owner: Filipe Farias Chagas. Formal review date: pending.
