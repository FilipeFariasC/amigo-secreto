# Do's and don'ts

> Status: provisional. Mirrors the rules in `docs/brand.md`.

Use these rules when creating UI, email, social assets, docs, or generated code.
Each `Don't` has a reason and a replacement action.

| Area         | Do                                                                                      | Don't                                                         | Why                                              |
| ------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------ |
| Color        | Use semantic roles such as `color.action.primary`                                       | Hardcode raw hex values in components                         | Themes and rebrands break inconsistently         |
| Color weight | Keep the canvas dominant, ink structural, and vermilion to one accent per surface       | Spread vermilion everywhere as decoration                     | It loses its meaning as action and attention     |
| Contrast     | Keep text on canvas or on ink with verified pairings                                    | Put ink text on vermilion (2.58:1)                            | It fails WCAG contrast                           |
| Logo         | Use the supplied pixel-art mark unchanged with the brand name beside it                 | Redraw, recolor, crop, or stretch it                          | Recognition and the owner's artwork are affected |
| Typography   | Use Atkinson Hyperlegible Next (400/700, self-hosted OFL) for display, body, and labels | Add unlicensed or one-off fonts                               | Licensing and hierarchy become unpredictable     |
| Shape        | Use 4px cards and controls, pill badges                                                 | Invent a new radius per component                             | The editorial system depends on consistent edges |
| Borders      | Use ink hairlines for cards, tags, and dividers                                         | Add decorative dashed or craft borders                        | Quiet rules carry the editorial identity         |
| Texture      | Keep the canvas flat with generous whitespace                                           | Layer gradients, glows, or grain over content                 | Readability and calm are the identity            |
| State        | Design all interaction states, including loading and error                              | Style only the default state                                  | Users lose feedback and recovery paths           |
| Motion       | Use short fades and the assignment reveal, honoring `prefers-reduced-motion`            | Use autoplay or unskippable motion                            | Accessibility and performance suffer             |
| Email        | Keep content readable without images and in plain text                                  | Put essential information in images only                      | Clients block images and differ in dark mode     |
| Voice        | Write pt-BR UI copy warm but direct                                                     | Use jokes in errors, destructive confirmations, or legal text | Recovery and consent need clarity                |
| Terminology  | Use one term per concept                                                                | Rename features per channel                                   | Users and support lose shared vocabulary         |
| Privacy      | Say plainly what is shared and when                                                     | Describe the app as public or social                          | Invitations are private and token-based          |
| SEO          | Generate metadata from canonical identity                                               | Duplicate organization facts in page metadata                 | Structured data drifts                           |
| Assets       | Record provenance, license, checksum, approval                                          | Reuse an asset found online                                   | Legal and brand risk                             |

## Replacement patterns

- Need a new color role? Add a semantic alias in `semantics/roles.json` that
  references a primitive in `tokens/primitives.json`, then document the intent.
- Need a new logo size? Verify legibility; do not stretch the primary lockup.
- Need a new tone? Add a context to `voice-and-tone/tone-matrix.md`, not a new
  personality.

## Review questions

- Is this change needed, or could an approved pattern cover it?
- Does it introduce a new raw value without a token?
- Does it preserve contrast, focus, reduced motion, and reflow?
- Does it reference approved assets and terminology?
- Can a human reviewer and an AI agent understand the rule without guessing?
