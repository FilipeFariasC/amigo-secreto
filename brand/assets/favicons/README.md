# Favicons and app icons

The current favicon is the primary logo PNG, declared in `index.html` as
`rel="icon"`; there is no dedicated SVG favicon, ICO fallback, Apple touch icon,
or maskable icon yet.

When the set is created:

- Provide 16x16, 32x32, and platform store sizes where required.
- Keep the mark legible at small sizes and on light/dark browser chrome.
- Respect maskable icon safe zones.
- Update manifest, HTML links, and cache version together.
- Record provenance and checksum in `../manifest.json`.
