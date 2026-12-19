# Style tile: editorial calmo R1 - grotesk tight

Status: provisional
Stage: exploration
Review outcome: pending

Revision of `editorial-calmo`. Same hypothesis and layout, sharper display
type and a warmer brick action.

## Hypothesis

A sparse editorial direction led by one large statement and generous
whitespace makes a private exchange feel considered and grown-up. R1 sharpens
the statement with a tight, heavy grotesk so the page reads as a confident
magazine cover rather than a quiet memo.

## Audience and evidence

- Audience: coworkers and adult friend groups, desktop and mobile.
- Evidence: `../../inspiration/sidopia.avif`, `joe-pilkington.avif`, and
  `town.avif`; observed on Sydopia: one-sentence hero, hover-led detail, ink
  `#242429`, highlight `#F3EDA0`.
- Open questions: does tight leading survive long pt-BR sentences?

## Visual rationale

The display face carries the identity: one statement, set tight and large,
against wide margins. Everything else recedes: hairline rules, small caps
labels, the single highlight. The action color stays warm so the page does not
turn cold.

## Color direction

- Canvas: warm paper `#F7F5F0`.
- Ink: near-black `#242429` (14.18:1 on canvas).
- Highlight: `#F3EDA0` (ink on it 12.82:1).
- Action: cinnabar `#B23A2B` (white on it 5.94:1; as text on canvas 5.46:1).
- Muted text: `#66666B` (5.24:1 on canvas).

## Typography direction

- Display: Archivo 600, self-hosted latin subset, `line-height: 0.95`, tracking
  `-0.02em`. Open-licensed (OFL); not the reference site's licensed font.
- Body: Public Sans 400, self-hosted latin subset.
- Labels: Public Sans 400, uppercase, `0.14em` tracking, small.

## Composition and spacing

- Same asymmetric grid as the baseline: one statement, one action per screen.
- Hairline rules instead of card shadows; underline fields.
- Cards are image-first with the title revealed on hover and focus.

## UI specimens

- Button: `Criar evento` cinnabar fill, white label.
- Link: underlined ink with a 1px offset.
- Form: underline field; error sentence in cinnabar.
- Alert: lowercase `atenção` label above one ink sentence.
- Card: image block with a rollover title.

## Voice and tone samples

- Hero: `Trocas de presente sem complicação.`
- CTA: `Ver todos os eventos →`
- Empty: `nada por aqui ainda`
- Error: `não foi possível enviar. tente de novo.`
- Success: `tudo certo. convite a caminho.`

## Accessibility

- Contrast: ink on canvas 14.18:1; ink on highlight 12.82:1; white on cinnabar
  5.94:1; cinnabar on canvas 5.46:1; muted on canvas 5.24:1.
- Ink on cinnabar is only 2.60:1, so cinnabar fills always use white labels.
- Hover-revealed content must also appear on focus and tap.
- Pending: forced colors, keyboard audit, 200% zoom with the tight display.

## Localization and RTL

- pt-BR runs 15-30% longer than English; tight leading must be re-tested with
  long words and line breaks.
- Latin subset only: no CJK coverage. RTL mirrors the asymmetry and arrow.

## Performance and resilience

- Two small latin subsets (Archivo 13.8 KB, Public Sans 14.6 KB) with
  `font-display: swap`.
- Email: falls back to the native stack; the layout must survive without webfonts.

## Risks and open questions

- Tight leading can clip accents (á, ç, ã) at large sizes; verify cap height and
  descenders.
- Owner review is pending.

## Evaluation

See `../evaluation-matrix.json` row `editorial-calmo-r1`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
