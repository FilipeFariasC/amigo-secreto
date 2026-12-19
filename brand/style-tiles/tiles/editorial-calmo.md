# Style tile: editorial calmo (calm editorial)

Status: provisional
Stage: exploration
Review outcome: pending

## Hypothesis

A sparse editorial direction led by one large statement and generous
whitespace makes a private exchange feel considered and grown-up: the interface
mostly disappears, type carries the identity, and a single highlighter accent
marks the moment of action.

## Audience and evidence

- Audience: coworkers and adult friend groups, desktop and mobile.
- Primary tasks: browse events, manage invitations, accept, draw, read the
  assignment.
- Evidence: the Sydopia reference screenshot in `../../inspiration/sidopia.avif`
  and the Siteinspire captures (`joe-pilkington.avif`, `town.avif`). Observed on
  the Sydopia site: a one-sentence hero, a horizontally moving work marquee that
  pauses on hover, stacked testimonial cards that shuffle on click, ink
  `#242429`, and a `#F3EDA0` selection highlight.
- Open questions: whether this sparseness suits dense management screens
  (participants, invitation history, per-link states).

## Visual rationale

It borrows composition, not identity: one statement per screen, small
lowercase eyebrow labels, hairline rules, image-first cards with hover
rollovers, and motion that responds to the pointer. The palette is nearly
monochrome: warm paper, near-black ink, one highlight, one brick accent.

## Color direction

- Canvas: warm paper `#F7F5F0`.
- Ink: near-black `#242429` (14.18:1 on canvas).
- Highlight: `#F3EDA0` (ink on it 12.82:1) for selection and emphasis.
- Accent: brick `#C03B2E` (white on it 5.38:1) for one action at a time.
- Muted text: `#66666B` (5.24:1 on canvas).

## Typography direction

- Display: a condensed grotesk with tight leading. Evaluate Archivo (OFL) or
  Anton (OFL) as open substitutes for the licensed Termina used on the
  reference site; do not copy the reference font.
- Body: a neutral grotesk. Evaluate Inter (OFL) or Public Sans (OFL) as open
  substitutes for Neue Haas Grotesk.
- Micro labels: lowercase, small, letter-spaced.

## Composition and spacing

- Hairline rules structure the page instead of card shadows.
- Asymmetric grid with wide margins: one statement, one action.
- Cards are image-first with the title revealed on hover and focus.
- Motion pauses on hover and is removed under reduced motion.

## UI specimens

- Button: `Criar evento` as a brick text link with an arrow, or a solid brick
  fill for the single main action.
- Link: underlined ink with a 1px offset.
- Form: underline field; error sentence below in brick.
- Alert: a lowercase `atenção` label above one ink sentence.
- Card: image block with a rollover title and service-style labels.

## Voice and tone samples

- Hero: `Trocas de presente sem complicação.`
- CTA: `Ver todos os eventos →`
- Empty: `nada por aqui ainda`
- Error: `não foi possível enviar. tente de novo.`
- Success: `tudo certo. convite a caminho.`

## Accessibility

- All text pairs above are verified. The highlight is never the only
  indicator: underline, arrow, and text always accompany it.
- Hover-revealed content must also appear on focus and tap.
- Pending: keyboard and tap equivalents for rollovers, forced-colors mode, and
  a focus ring that survives on ink surfaces.

## Localization and RTL

- Large statements need pt-BR length checks; Portuguese runs longer than
  English.
- RTL mirrors the asymmetry and the arrow direction.

## Performance and resilience

- Few colors and no heavy ornament. Fonts are the main cost; self-host
  subsets.
- Email: hairline rules render inconsistently, so email uses solid 1px borders.

## Risks and open questions

- Sparse layouts can hide essential controls (resend, rotate link) behind
  ambiguity.
- Hover-led identity can fail on touch and keyboard.
- Reference fonts are licensed to the reference site; only open substitutes
  may be used.

## Evaluation

See `../evaluation-matrix.json` row `editorial-calmo`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
