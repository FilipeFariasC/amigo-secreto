# Do's and don'ts

> Status: provisional. Mirrors the rules in `docs/brand.md`.

Use these rules when creating UI, email, social assets, docs, or generated code.
Each `Don't` has a reason and a replacement action.

| Area         | Do                                                                                      | Don't                                                         | Why                                              |
| ------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------ |
| Color        | Use semantic roles such as `color.action.primary`                                       | Hardcode raw hex values in components                         | Themes and rebrands break inconsistently         |
| Color weight | Keep roughly 60% paper, 30% forest, 10% wax                                             | Spread wax everywhere as decoration                           | Wax loses its meaning as action and seal         |
| Contrast     | Keep text on paper or on forest with verified pairings                                  | Put wax text on forest (2.46:1)                               | It fails WCAG contrast                           |
| Logo         | Use the supplied pixel-art mark unchanged with the brand name beside it                 | Redraw, recolor, crop, or stretch it                          | Recognition and the owner's artwork are affected |
| Typography   | Use Fraunces for display and the native sans stack for body                             | Add unlicensed or one-off fonts                               | Licensing and hierarchy become unpredictable     |
| Shape        | Use 12px cards, 10px controls, pill badges                                              | Invent a new radius per component                             | The paper metaphor depends on consistent edges   |
| Tag borders  | Apply dashed gift-tag borders to envelope, invitation, reveal, empty, and legal moments | Dash every card                                               | Selective use keeps the metaphor meaningful      |
| Texture      | Keep paper grain at low opacity                                                         | Let grain reduce text contrast                                | Readability is a constraint                      |
| State        | Design all interaction states, including loading and error                              | Style only the default state                                  | Users lose feedback and recovery paths           |
| Motion       | Use short fades and the envelope reveal, honoring `prefers-reduced-motion`              | Use autoplay or unskippable motion                            | Accessibility and performance suffer             |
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
