# Style tile: noite de encontro (evening gathering)

Status: provisional
Stage: exploration
Review outcome: pending

## Hypothesis

A cozy evening direction (deep plum night, warm amber glow, soft rounded
surfaces) makes the exchange feel like a dinner party after dark: intimate and
festive, with bright text so deadlines and status stay calm and readable.

## Audience and evidence

- Audience: friend groups and families celebrating at night; phone-first.
- Primary tasks: create, invite, accept, set a hint, draw, reveal.
- Evidence: the owner-generated gathering illustrations in
  `../../inspiration/` (warm group scenes) and the Dribbble friendship set.
- Open questions: whether a dark canvas should be the default or a mode; how it
  feels in daylight.

## Visual rationale

The night canvas is the room, layered surfaces are the table setting, and
amber is the candle. The sealed-envelope reveal becomes the lit moment of the
flow. Rounded, soft-edged cards keep the darkness friendly rather than severe.

## Color direction

- Canvas: night plum `#221B33`; raised surface `#2E2545`.
- Text: warm ivory `#F6EFE6` (14.46:1 on canvas, 12.55:1 on surface).
- Lantern amber `#F2A65A` (night text on it 8.15:1).
- Toasted rose `#E86A5E` (night text on it 5.23:1).
- Soft lilac `#B8A9D9` (7.63:1 on canvas) for links and focus.

## Typography direction

- Display: a warm high-contrast serif; Fraunces remains viable here.
- Body and controls: native sans stack.
- Gift-tag data: native mono stack.

## Composition and spacing

- Cards at 20px radius, layered surfaces with soft inner glow.
- Generous spacing; one amber action per surface.
- The reveal moment gets the only strong glow; everything else stays calm.

## UI specimens

- Button: `Criar evento` amber fill with night text.
- Link: lilac underline with offset.
- Form: field on surface; rose error sentence with an icon.
- Alert: amber-tinted surface, ivory text, explicit label.
- Card: dark surface, tag label, one action.

## Voice and tone samples

- Hero: `Uma noite de surpresas.`
- CTA: `Começar o amigo secreto`
- Empty: `A roda ainda está vazia.`
- Error: `O convite não saiu. Compartilhe o link.`
- Success: `Sorteado. Seu envelope está pronto.`

## Accessibility

- Text pairs above are verified. Amber and rose are used as fills with night
  text, never as small text on the dark canvas.
- Focus ring: 2px lilac with a 2px offset.
- Glow is decorative and removed under reduced motion.
- Pending: forced-colors mode, and an audit of every tinted surface once
  implemented.

## Localization and RTL

- pt-BR first; long strings checked in cards.
- RTL: standard flow; the reveal animation direction mirrors.

## Performance and resilience

- Dark canvases hide image edges; illustrations need transparent backgrounds.
- Email: dark-mode inversion in some clients must be tested; the email keeps a
  light fallback.

## Risks and open questions

- A dark default is unusual for this product and can feel heavy for a
  celebration.
- Tinted surfaces multiply quickly; keep a small palette.
- Owner review is pending.

## Evaluation

See `../evaluation-matrix.json` row `noite-de-encontro`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
