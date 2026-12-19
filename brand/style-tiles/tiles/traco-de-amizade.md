# Style tile: traço de amizade (friendship line)

Status: provisional
Stage: exploration
Review outcome: pending

## Hypothesis

A hand-drawn line direction (single-weight ink lines, white canvas, two spot
colors) makes the exchange feel human and handmade, like a note passed
between friends, and keeps the interface extremely light.

## Audience and evidence

- Audience: close friend groups who value a personal, handmade feel.
- Primary tasks: create, invite, accept, hint, draw, reveal.
- Evidence: the line and doodle work among the Dribbble friendship shots
  (`friends-painting.webp`, `friendship.webp`, `happy-hour.webp`).
- Open questions: consistent line art needs an illustrator; how to keep state
  meaning without relying on color.

## Visual rationale

Characters and objects are drawn, not filled: one line weight, rounded caps,
imperfect circles around important words, scribble underlines. Two spot colors
carry action and status; everything else is ink on white. The result reads as a
sketchbook, not a toy.

## Color direction

- Canvas: white `#FFFFFF`; paper `#FAFAF7`.
- Ink: `#1F2328` (15.80:1 on white).
- Spot red `#C0431F` (white on it 5.17:1).
- Spot blue `#2F6B8F` (white on it 5.80:1).
- No tints: states use a label, an icon, and a line style in addition to color.

## Typography direction

- Display: the line art leads; type stays quiet. Evaluate a friendly grotesk
  such as Public Sans (OFL) for all UI.
- Accent: a hand-written face only for decorative notes. Evaluate Caveat (OFL),
  never for labels or errors.
- Mono for invitation tokens.

## Composition and spacing

- Sketch borders as small inline SVGs, 12px radius, lots of white.
- Doodle arrows connect steps in the flow.
- Hand-drawn underline under section titles; one accent per screen.

## UI specimens

- Button: `Entrar no evento` red fill, white label.
- Link: ink underline with a drawn hover shift.
- Form: field with a hand-drawn error circle and a plain-text error sentence.
- Alert: dashed hand border, ink text, explicit label.
- Card: doodle header, short content, one action.

## Voice and tone samples

- Hero: `Vamos trocar presentes?`
- CTA: `Entrar na roda`
- Empty: `Nada por aqui. Que tal começar?`
- Error: `Ops, não deu. Tente outra vez.`
- Success: `Pronto! Seu par está guardado.`

## Accessibility

- White on red and blue are verified above.
- Hand-drawn borders are never the only affordance; every control keeps a
  normal focus ring and hit area.
- The script font is decorative only and always paired with plain text.
- Pending: draw-on animation under reduced motion, forced colors.

## Localization and RTL

- pt-BR first; sketch underlines must size to long words.
- RTL: arrows and underlines mirror.

## Performance and resilience

- Inline SVG doodles are tiny; no image weight.
- Email: sketch borders fall back to dashed CSS borders.

## Risks and open questions

- Hand-drawn UI can look unfinished if line quality is inconsistent.
- Needs an illustrator for a coherent set, which is a real cost.
- Owner review is pending.

## Evaluation

See `../evaluation-matrix.json` row `traco-de-amizade`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
