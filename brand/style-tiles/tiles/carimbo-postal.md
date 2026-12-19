# Style tile: carimbo postal (postal stamp)

Status: provisional
Stage: exploration
Review outcome: pending

## Hypothesis

A postal direction (stamps, postmarks, perforations, airmail edges) turns the
invitation itself into the brand: every card is a piece of mail. That fits an
app whose core objects are invites, envelopes, and sealed assignments.

## Audience and evidence

- Audience: groups that mostly meet through WhatsApp invites.
- Primary tasks: send an invite, track its state, accept, draw, open the
  sealed assignment.
- Evidence: the envelope and tag icons already in `../assets/icons/`, the
  gift-exchange illustrations, and the friendship set for stamp art.
- Open questions: how far the metaphor goes before it implies physical mail.

## Visual rationale

The stamp frame is a 1px ink border with a perforated edge; the postmark is
rotated mono text; airmail stripes appear only on envelopes. The existing
envelope and tag assets become first-class brand objects instead of decoration.

## Color direction

- Canvas: aged paper `#F5EFE2`.
- Ink: `#22303C` (11.78:1 on canvas).
- Stamp red `#C8402F` (white on it 4.96:1).
- Postal teal `#2E6E62` (white on it 5.96:1).
- Kraft `#D9B98C` (ink on it 7.24:1).

## Typography direction

- Display: a sturdy grotesk. Evaluate Space Grotesk (OFL).
- Data and postmarks: mono. Evaluate IBM Plex Mono (OFL).
- Labels: uppercase, tracked, small.

## Composition and spacing

- 8px radius; stamp perforations via a CSS mask, always decorative.
- Postmarks rotate up to 8 degrees only in decorative headers.
- Dashed airmail stripes are reserved for envelope moments.
- Postcards use address lines for the participant list.

## UI specimens

- Button: `Enviar convite` stamp red fill with white label.
- Link: ink underline.
- Form: field with an error line in stamp red plus a plain sentence.
- Alert: postmark label above one ink sentence.
- Card: postcard layout with a stamp corner and address lines.

## Voice and tone samples

- Hero: `Sua surpresa vai pelo correio.`
- CTA: `Selar o convite`
- Empty: `Caixa de entrada vazia.`
- Error: `Carta devolvida: o e-mail não saiu.`
- Success: `Sorteio lacrado.`

## Accessibility

- All text pairs above are verified.
- Perforation and rotation are decorative; DOM order stays logical for screen
  readers.
- Focus ring: 2px ink with a 2px offset, visible on all fills.
- Pending: forced colors, and a check that decorative stamps never look like
  real postage.

## Localization and RTL

- pt-BR first; postmark text stays short.
- RTL: postmark rotation mirrors; airmail stripes are direction-neutral.

## Performance and resilience

- Perforation masks can be expensive; test on low-end phones and fall back to a
  plain dashed border.
- Email: the postcard layout maps naturally to table structure.

## Risks and open questions

- The metaphor can imply that something is physically mailed when it is only emailed.
- Too many decorative stamps can add noise around states.
- Owner review is pending.

## Evaluation

See `../evaluation-matrix.json` row `carimbo-postal`.

## Outcome

Pending owner review. Do not promote without an approved decision record.
