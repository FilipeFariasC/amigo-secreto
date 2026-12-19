# Example: primary button

> Status: provisional. Reference values by token ID, not raw values.

## Anatomy

- Label: short action verb from `voice-and-tone/microcopy.md`.
- Optional leading icon from `assets/icons/`; decorative icons are hidden from assistive technology.
- No hidden label; no title-only meaning.

## Variants

| Variant   | Use                                | Token or rule                                     |
| --------- | ---------------------------------- | ------------------------------------------------- |
| Primary   | The one main action on a surface   | `color.action.primary` on paper                   |
| Secondary | Strong alternative, forest surface | `color.surface.strong` with `color.text.onStrong` |
| Ghost     | Cancel or low-emphasis actions     | transparent background, `color.border.strong`     |

## States

| State         | Requirement                                  | Token or rule                           |
| ------------- | -------------------------------------------- | --------------------------------------- |
| Default       | Clear action and contrast                    | `color.action.primary`                  |
| Hover         | Visible change, not the only signal          | `color.action.hover`                    |
| Focus-visible | Persistent, visible ring                     | `color.focus.ring`                      |
| Active        | Immediate feedback                           | `motion.feedback.short`                 |
| Disabled      | Perceivable and explained                    | `color.text.muted` plus a nearby reason |
| Loading       | Progress announced; duplicate submit blocked | text or spinner plus a live region      |
| Error/retry   | Recovery action named                        | `Reenviar e-mail`                       |

## Accessibility

- Native `button` or `a[href]` with the correct role.
- Keyboard operable; focus visible; no positive `tabindex`.
- Target size at least 44x44 CSS px for primary controls.
- Do not use color alone to distinguish primary/destructive.

## Do / Don't

- Do: `Criar convite`
- Don't: `OK`
- Do: `Revogar` with a confirmation naming the consequence.
- Don't: style a destructive action as the primary positive action.

## References

- `semantics/components.json` for button aliases.
- `semantics/states.json` for state contracts.
- `design/dos-and-donts.md` for rationale.
