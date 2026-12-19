# Icons and supporting art

Hand-drawn forest line art and textures used decoratively across the UI:

- `envelope.svg`, `box.svg`, `tag.svg` — supporting illustrations with kraft
  fills and wax-seal accents.
- `paper-grain.svg` — repeated paper texture behind the page at low opacity; it
  must never reduce text contrast.

Rules:

- All SVGs have a `viewBox`, no scripts, no external references, and are used
  with `alt=""` / `aria-hidden` because the surrounding text carries meaning.
- Use one consistent stroke weight and corner treatment; do not mix unlicensed
  icon sets with this set.
- Record each file in `../manifest.json`.
