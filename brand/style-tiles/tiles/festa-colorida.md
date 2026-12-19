# Style tile: festa colorida (colorful celebration)

Status: provisional
Stage: exploration
Review outcome: pending

## Hypothesis

A saturated, illustrated celebration direction makes a private gift exchange
feel like a party invitation instead of a form: flat friendly characters,
confetti shapes, and warm color blocks keep a group event playful, while plum
ink text keeps deadlines and actions perfectly legible.

## Audience and evidence

- Audience: friend groups and families organizing a casual Secret Santa in
  Brazil, mostly on a phone.
- Primary tasks: create an event, invite the group, accept, set a hint, draw,
  open the sealed assignment.
- Evidence: the Dribbble friendship illustrations in `../../inspiration/`
  (flat shapes, warm palettes, simple silhouettes) and the owner-generated
  gift-exchange illustrations.
- Open questions: how much illustration the product can carry before it slows
  the page; whether confetti survives a reduced-motion preference.

## Visual rationale

The illustrations share flat color blocks, thick simple silhouettes, and warm
backgrounds. The tile translates that into illustration-led hero and empty
states, confetti as a section divider, slight card rotation, and a cream canvas
so the color blocks stay cheerful rather than loud.

## Color direction

- Canvas: cream `#FFF6EC`.
- Ink text: plum `#2B2440` (13.75:1 on cream).
- Primary action: coral `#C93A25` (white text 5.10:1).
- Playful accents: marigold `#F2B705` (ink 8.08:1), teal `#1F6F5C` (white
  6.02:1), pink `#E86A92` (ink 4.83:1).
- Accents are fills and illustration only; they are never small text on each
  other.

## Typography direction

- Display: a friendly rounded or chunky grotesk. Evaluate Bricolage Grotesque
  (OFL) against keeping Fraunces at 600 for warmth.
- Body and controls: native sans stack.
- Labels: short uppercase tags for invitation and participant states.

## Composition and spacing

- Cards at 16px radius with a 2px ink outline on tags and empty states.
- Rotation stays within 2 degrees and is removed under reduced motion.
- Confetti appears only at empty, success, and reveal moments.
- One primary action per card; illustration gets generous space.

## UI specimens

- Button: `Sortear agora` coral fill, white label.
- Link: underlined plum ink with a visible focus ring.
- Form: labeled fields; inline error in ink with a coral icon.
- Alert: `O sorteio ainda não pode acontecer.` on marigold tint with ink text.
- Card: tag-shaped header with an illustrated empty state.

## Voice and tone samples

- Hero: `Vai ter troca de presentes?`
- CTA: `Começar a brincadeira`
- Empty: `Ninguém entrou ainda. Convide a turma.`
- Error: `Não conseguimos enviar o convite. Copie o link e mande no grupo.`
- Success: `Presente sorteado! Guarde o seu envelope.`

## Accessibility

- The contrast pairs above are verified; coral is used only as a fill behind
  white labels at 16px or larger (5.10:1).
- Rotation and confetti are decorative and disabled under reduced motion.
- Color is never the only status carrier; every state keeps a label and icon.
- Pending: forced-colors mode, keyboard audit, and 200% zoom with confetti.

## Localization and RTL

- pt-BR first. Long strings must be tested against the illustration column.
- RTL: rotation signs flip; confetti is decorative and direction-neutral.

## Performance and resilience

- Illustrations are small cached SVGs; confetti is one inline sprite.
- Email: the palette survives a table layout with no illustration dependency.

## Risks and open questions

- Playfulness can undercut the seriousness of deadlines and privacy.
- Too many accents can weaken the action hierarchy.
- Owner review is pending.

## Evaluation

See `../evaluation-matrix.json` row `festa-colorida`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
