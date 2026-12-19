# Style tile: papel & surpresa (current direction)

Status: provisional
Stage: exploration
Review outcome: pending

## Hypothesis

A warm, paper-and-wax craft identity makes a private gift exchange feel
personal and trustworthy without hiding deadlines, invitations, or assignment
state. It is already implemented in the product and needs formal review, not
reinvention.

## Audience and evidence

- Audience: groups of friends, family, and coworkers in Brazil.
- Primary tasks: create an event, invite the group, accept an invite, set a hint, draw once, open the sealed assignment.
- Evidence: `docs/brand.md`, `src/styles.css`, `tests/unit/brand.test.ts` contrast checks.
- Open questions: dark-mode need, social card design, formal owner approval.

## Visual rationale

Kraft paper, gift tags, wax seals, and a sealed envelope map directly to the
exchange ritual. Paper dominates so text stays calm; forest carries authority;
wax is reserved for action and seals. Dashed tag borders appear only at ritual
moments (envelope, invitation, reveal, empty, legal).

## Color direction

- Canvas: paper `#FAF6F0` with soft paper surfaces.
- Text and strong surfaces: forest `#1B3B2B`.
- Action and seal: wax `#C83E37`, never as text on forest.
- Status tints: forest for success, gold for warning, wax for danger, always with text.

## Typography direction

- Display and headings: Fraunces (variable 600-700), self-hosted latin subset.
- Body and controls: native sans stack, no download.
- Gift-tag data: native mono stack.

## Composition and spacing

- Cards at 12px radius, controls at 10px, badges as pills.
- Hairline forest borders and soft shadows.
- Generous paper margins; one primary action per surface.

## UI specimens

- Button: `Criar convite` in wax on paper.
- Link: underlined forest text with a visible focus ring.
- Form: labeled fields with inline errors and a recovery sentence.
- Alert: text plus tint, never color alone.
- Card: gift-tag header, short content, one action.

## Voice and tone samples

- Hero: `Quem vai presentear quem?`
- CTA: `Começar um Amigo Secreto`
- Empty: `Nenhum evento ainda`
- Error: `O e-mail não foi enviado. Compartilhe este link diretamente.`
- Success: `Pista guardada.`

## Accessibility

- Contrast pairings verified: forest on paper 11.43:1, white on wax 5.00:1, wax on paper 4.64:1.
- Wax on forest (2.46:1) is never used for text.
- Visible focus ring, 44px primary targets, reduced-motion support, 320px reflow.
- Pending: forced-colors mode and full keyboard audit.

## Localization and RTL

- pt-BR only today; the system sans stack covers many scripts but Fraunces is latin-only.
- RTL is not tested; layout uses standard flow but has no `dir` audit.

## Performance and resilience

- Self-hosted 67KB Fraunces subset with `font-display: swap`; no Google Fonts request.
- Small SVGs and one 512px logo pair; paper grain is a single repeated SVG.
- Email identity repeats the palette with table layout and no external images.

## Risks and open questions

- Owner review has not happened; status stays provisional.
- Dark mode and high-contrast variants do not exist.
- No reversed logo variant for forest surfaces.

## Evaluation

See `../evaluation-matrix.json` row `papel-surpresa`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
