# Style tile: editorial calmo R3 - mono labels

Status: provisional
Stage: exploration
Review outcome: pending

Revision of `editorial-calmo`. Monospace enters for labels and data; the
action deepens to oxblood.

## Hypothesis

A sparse editorial direction where monospace carries every piece of data
(dates, deadlines, invitation codes, states) makes the private exchange feel
precise and trustworthy, like a stamped record. The grotesk display keeps it
friendly.

## Audience and evidence

- Audience: organizers who manage several events and care about deadlines.
- Evidence: the editorial captures in `../../inspiration/` and the tag and
  envelope assets, which already treat tokens as data.
- Open questions: does mono on labels slow scanning in pt-BR?

## Visual rationale

Three roles, three faces: Schibsted Grotesk for statements, Hanken Grotesk
for prose, IBM Plex Mono for anything that is data. The mono labels echo the
gift-tag idea without the craft texture. Oxblood is the most serious action
color of the set.

## Color direction

- Canvas: warm paper `#F7F5F0`.
- Ink: near-black `#242429` (14.18:1 on canvas).
- Highlight: `#F3EDA0` (ink on it 12.82:1).
- Action: oxblood `#8E2A24` (white on it 8.38:1; as text on canvas 7.69:1).
- Muted text: `#66666B` (5.24:1 on canvas).

## Typography direction

- Display: Schibsted Grotesk 600, self-hosted latin subset (OFL).
- Body: Hanken Grotesk 400, self-hosted latin subset (OFL).
- Labels and data: IBM Plex Mono 500, self-hosted latin subset (OFL),
  uppercase, `0.08em` tracking.

## Composition and spacing

- Data rows align on a mono grid; deadlines and codes never wrap mid-token.
- Hairline rules separate mono metadata from prose.
- One oxblood action per screen.

## UI specimens

- Button: `Criar evento` oxblood fill, white label.
- Link: underlined ink.
- Form: underline field; oxblood error sentence.
- Alert: mono `atenção` label above one ink sentence.
- Card: mono deadline line, grotesk title, one action.

## Voice and tone samples

- Hero: `Trocas de presente sem complicação.`
- CTA: `Ver todos os eventos →`
- Empty: `nada por aqui ainda`
- Error: `não foi possível enviar. tente de novo.`
- Success: `tudo certo. convite a caminho.`

## Accessibility

- Contrast: ink on canvas 14.18:1; ink on highlight 12.82:1; white on oxblood
  8.38:1; oxblood on canvas 7.69:1; muted on canvas 5.24:1.
- Ink on oxblood is 1.84:1; oxblood fills always use white labels.
- Mono is used for short labels only, never for paragraphs.
- Pending: forced colors, keyboard audit, zoom with mono labels.

## Localization and RTL

- pt-BR accents in mono need a glyph check (ã, ç, é) in the subset.
- Latin subset only; no CJK. RTL mirrors the grid.

## Performance and resilience

- Three latin subsets: Schibsted 25.2 KB, Hanken 13.5 KB, Plex Mono 14.9 KB.
- Email: mono falls back to the native mono stack.

## Risks and open questions

- Three families raise cost and inconsistency risk for one product.
- Mono can read as "developer tool" instead of celebration.
- Owner review is pending.

## Evaluation

See `../evaluation-matrix.json` row `editorial-calmo-r3`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
