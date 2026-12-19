# Style tile: editorial calmo R2 - editorial serif

Status: provisional
Stage: exploration
Review outcome: pending

Revision of `editorial-calmo`. A serif display carries the statement; the
action moves to terracotta.

## Hypothesis

A sparse editorial direction with a high-contrast serif display feels literary
and warm: the exchange reads like a well-made invitation, not a dashboard.
The serif does the expressive work while layout stays quiet.

## Audience and evidence

- Audience: coworkers and adult friend groups who value a personal tone.
- Evidence: the editorial institution captures in `../../inspiration/`
  (`joe-pilkington.avif`, `town.avif`) and the warm gift-exchange images.
- Open questions: does a serif display suit operational screens (deadlines,
  invitation states)?

## Visual rationale

Instrument Serif is a display-only face with strong thick-thin contrast; it is
used at large sizes and never for UI labels. The sans body keeps forms and
status text plain. Terracotta adds warmth without leaving the brick family.

## Color direction

- Canvas: warm paper `#F7F5F0`.
- Ink: near-black `#242429` (14.18:1 on canvas).
- Highlight: `#F3EDA0` (ink on it 12.82:1).
- Action: terracotta `#A9432B` (white on it 5.96:1; as text on canvas 5.47:1).
- Muted text: `#66666B` (5.24:1 on canvas).

## Typography direction

- Display: Instrument Serif 400, self-hosted latin subset (OFL). Regular only;
  no bold display.
- Body: Public Sans 400, self-hosted latin subset.
- Labels: Public Sans 400, uppercase, tracked.

## Composition and spacing

- Generous line height for the serif statement; measure capped near 20 words
  per line.
- Hairline rules; underline fields; image-first cards.
- One action per screen, terracotta.

## UI specimens

- Button: `Criar evento` terracotta fill, white label.
- Link: underlined ink.
- Form: underline field; terracotta error sentence.
- Alert: lowercase `atenção` label above one ink sentence.
- Card: image block with a serif rollover title.

## Voice and tone samples

- Hero: `Trocas de presente sem complicação.`
- CTA: `Ver todos os eventos →`
- Empty: `nada por aqui ainda`
- Error: `não foi possível enviar. tente de novo.`
- Success: `tudo certo. convite a caminho.`

## Accessibility

- Contrast: ink on canvas 14.18:1; ink on highlight 12.82:1; white on
  terracotta 5.96:1; terracotta on canvas 5.47:1; muted on canvas 5.24:1.
- Ink on terracotta is 2.59:1, so terracotta fills always use white labels.
- Serif display is decorative: headings keep semantic levels and the body
  carries all instructions.
- Pending: forced colors, keyboard audit, long pt-BR headings.

## Localization and RTL

- The serif is latin-only; no CJK. Long compounds like "compartilhamento"
  stress the display measure.
- RTL mirrors the asymmetry and arrow.

## Performance and resilience

- Instrument Serif 21 KB and Public Sans 14.6 KB latin subsets.
- Email: serif falls back to Georgia; layout does not depend on the webfont.

## Risks and open questions

- A display-only serif can look inconsistent when mixed with a plain sans at
  similar sizes.
- Owner review is pending.

## Evaluation

See `../evaluation-matrix.json` row `editorial-calmo-r2`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
