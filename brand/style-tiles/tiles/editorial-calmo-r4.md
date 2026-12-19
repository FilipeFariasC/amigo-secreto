# Style tile: editorial calmo R4 - legibility first

Status: provisional
Stage: exploration
Review outcome: pending

Revision of `editorial-calmo`. One purpose-built legible face everywhere; the
action returns to a vivid vermilion.

## Hypothesis

A sparse editorial direction built entirely on a typeface designed for low
vision keeps the considered tone while making every label, error, and deadline
easier to read. Accessibility is the identity, not a checklist at the end.

## Audience and evidence

- Audience: everyone, with explicit care for older relatives and low-vision users.
- Evidence: the editorial captures in `../../inspiration/`; the project's existing
  contrast tests in `tests/unit/brand.test.ts`.
- Open questions: Atkinson Hyperlegible Next has narrower weight range; does the
  display statement lose character?

## Visual rationale

Atkinson Hyperlegible Next distinguishes commonly confused glyphs (I, l, 1; O, 0) by design. Using it for display, body, and labels removes mixing risk and
keeps the page honest. Vermilion is the brightest action of the set and stays
AA for white text.

## Color direction

- Canvas: warm paper `#F7F5F0`.
- Ink: near-black `#242429` (14.18:1 on canvas).
- Highlight: `#F3EDA0` (ink on it 12.82:1).
- Action: vermilion `#B5361F` (white on it 5.98:1; as text on canvas 5.49:1).
- Muted text: `#66666B` (5.24:1 on canvas).

## Typography direction

- Display, body, labels: Atkinson Hyperlegible Next 400, self-hosted latin
  subset (OFL). Display sizes carry the hierarchy; labels use uppercase and
  tracking.
- No second family. Weight variation is limited to what is bundled.

## Composition and spacing

- Larger base size (17-18px) and looser line height than the baseline.
- Short measures (60-65 characters), generous margins.
- Hairline rules; underline fields; image-first cards.

## UI specimens

- Button: `Criar evento` vermilion fill, white label.
- Link: underlined ink.
- Form: underline field; vermilion error sentence with an icon.
- Alert: lowercase `atenção` label above one ink sentence.
- Card: image block with a rollover title.

## Voice and tone samples

- Hero: `Trocas de presente sem complicação.`
- CTA: `Ver todos os eventos →`
- Empty: `nada por aqui ainda`
- Error: `não foi possível enviar. tente de novo.`
- Success: `tudo certo. convite a caminho.`

## Accessibility

- Contrast: ink on canvas 14.18:1; ink on highlight 12.82:1; white on
  vermilion 5.98:1; vermilion on canvas 5.49:1; muted on canvas 5.24:1.
- Ink on vermilion is 2.58:1; vermilion fills always use white labels.
- Glyph disambiguation and spacing are the point of this revision.
- Pending: forced colors, keyboard audit, 200% zoom.

## Localization and RTL

- pt-BR first. The family is latin-only in this subset; CJK is not covered.
- RTL mirrors the asymmetry and arrow.

## Performance and resilience

- One 12 KB latin subset; the lightest revision.
- Email: falls back to the native stack without layout change.

## Risks and open questions

- One family for everything can flatten voice and display character.
- Owner review is pending.

## Evaluation

See `../evaluation-matrix.json` row `editorial-calmo-r4`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
