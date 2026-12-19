# Style tile: editorial calmo R5 - brick-free control

Status: provisional
Stage: exploration
Review outcome: pending

Revision of `editorial-calmo`. The action becomes ink; brick survives only for errors and focus. Control for the question: does the product need a warm action color at all?

## Hypothesis

A sparse editorial direction where the primary action is plain ink, and brick appears only when something needs attention, is calmer and more honest: the page has exactly one loud element, and it is always a problem or a focus ring.

## Audience and evidence

- Audience: coworkers and adult friend groups.
- Evidence: the editorial captures in `../../inspiration/`; the baseline
  `editorial-calmo` tile and its `#C03B2E` brick.
- Open questions: is a black action button too austere for a celebration
  product?

## Visual rationale

Newsreader at a display optical size gives warmth without color; Instrument
Sans keeps the body neutral. With the action in ink, hierarchy comes from size
and position alone. Brick is reserved, so its appearance always means
"attention" or "focused".

## Color direction

- Canvas: warm paper `#F7F5F0`.
- Ink: near-black `#242429` (14.18:1 on canvas).
- Highlight: `#F3EDA0` (ink on it 12.82:1).
- Action: ink `#242429` fill with white label.
- Attention: brick `#C03B2E` only for error text and focus rings (4.93:1 on
  canvas).
- Muted text: `#66666B` (5.24:1 on canvas).

## Typography direction

- Display: Newsreader 500 with optical sizing, self-hosted latin subset (OFL).
- Body: Instrument Sans 400, self-hosted latin subset (OFL).
- Labels: Instrument Sans 400, uppercase, tracked.

## Composition and spacing

- One ink action per screen; brick never fills a button.
- Hairline rules; underline fields; image-first cards.
- Focus ring is brick at 2px with a 2px offset.

## UI specimens

- Button: `Criar evento` ink fill, white label.
- Link: underlined ink.
- Form: underline field; brick error sentence.
- Alert: lowercase `atenção` label above one ink sentence.
- Card: image block with a rollover title.

## Voice and tone samples

- Hero: `Trocas de presente sem complicação.`
- CTA: `Ver todos os eventos →`
- Empty: `nada por aqui ainda`
- Error: `não foi possível enviar. tente de novo.`
- Success: `tudo certo. convite a caminho.`

## Accessibility

- Contrast: ink on canvas 14.18:1; ink on highlight 12.82:1; white on ink
  15.4:1 (computed from the same luminance pair); brick on canvas 4.93:1;
  muted on canvas 5.24:1.
- Brick is never used as a fill behind text in this revision.
- Focus ring: brick clears 4.93:1 on canvas but only 2.86:1 against ink fills,
  so ink surfaces need a highlight or white inner ring.
- Pending: forced colors, keyboard audit, focus-ring contrast on every surface.

## Localization and RTL

- pt-BR first; long statements re-checked.
- Latin subset only; no CJK. RTL mirrors the asymmetry and arrow.

## Performance and resilience

- Two latin subsets: Newsreader 60.7 KB (optical-size variable) and Instrument
  Sans 16.9 KB.
- Email: serif falls back to Georgia; no layout dependency.

## Risks and open questions

- Without a warm action color, celebration may read as corporate.
- Brick reserved for errors can make the whole product feel neutral.
- Owner review is pending.

## Evaluation

See `../evaluation-matrix.json` row `editorial-calmo-r5`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
