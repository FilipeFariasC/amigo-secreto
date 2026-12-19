# Brand style tiles

Style tiles are **provisional visual directions** used before committing to a
specific brand identity. They sit between a mood board and a design system:

- A mood board gathers inspiration.
- A style tile tests a concrete visual direction with rationale, specimens,
  voice samples, and accessibility notes.
- The approved brand specification becomes the source of truth for delivery.

Style tiles are not approved identity. They are briefing examples for human and
AI design work. Never present them as final brand work.

## When to use

Use style tiles when:

- the brand direction is genuinely undecided;
- a rebrand or new visual identity is explicitly authorized;
- stakeholders need to compare distinct directions before implementation;
- a research finding suggests the current identity no longer fits.

Do not use style tiles when:

- an approved brand guide already exists and the task is implementation;
- the request is only a component, page, email, or copy change;
- no owner has authorized visual exploration;
- the goal is to bypass an existing approval.

## Senior design practice

1. **Write a hypothesis.** Each tile must solve a named problem for a named
   audience. Do not create color-only variants of the same idea.
2. **Use 2–4 distinct directions.** Fewer can be narrow; more dilutes review.
3. **Show real specimens.** Include a button, link, form field with error,
   alert/empty state, and content card. Avoid mood-only imagery.
4. **Include copy.** Hero, CTA, empty-state, error, and success samples reveal
   whether the visual tone matches the voice.
5. **Test accessibility.** WCAG 2.2 AA contrast, visible focus, keyboard,
   target size, reduced motion, zoom/reflow, forced colors, and no color-only
   meaning.
6. **Design for real content.** Check long translations, RTL, CJK, enlarged
   text, and empty/error states.
7. **Consider performance.** Image/font cost, layout stability, email clients,
   and offline/local-first constraints.
8. **Cover channels.** Web, product UI, email, social, docs, and app icons may
   adapt but must remain coherent.
9. **Respect provenance.** Reference images, fonts, and icons only when their
   source and license are known.
10. **Record evidence.** Research, constraints, open questions, and reviewer
    decisions belong in the tile and the evaluation matrix.
11. **Decide with the owner.** A tile becomes canonical only when the brand
    owner approves it and its values are promoted into the main brand topics.
12. **Preserve history.** Keep rejected tiles and rationale for future review.

## Read order

1. `index.json` — tile registry and status.
2. `evaluation-matrix.json` — shared review criteria.
3. `tiles/*.md` — individual directions.
4. `decision-record.md` — outcome, owner, and promotion plan.

## Promotion path

When a direction is selected:

1. Move the rationale into `../design/visual-intent.md`.
2. Promote approved raw values into `../tokens/` and `../semantics/`.
3. Record approved assets in `../assets/manifest.json`.
4. Align `../voice-and-tone/` with the selected copy samples.
5. Update `../seo/` metadata and social assets if needed.
6. Mark the decision record approved and set the main manifest status only when
   the full package is complete.

Rejected tiles remain as history. Do not silently delete them.

## Status

The whole style-tile set is `provisional` until the owner approves a decision.
Individual tiles use `provisional` with a `reviewOutcome` of `pending`,
`selected`, `rejected`, or `needs-iteration`.
