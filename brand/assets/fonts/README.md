# Fonts

- `fraunces-latin.woff2` - latin subset of Fraunces, self-hosted with
  `font-display: swap` and preloaded from the document shell.
- `OFL.txt` - SIL Open Font License 1.1 text for Fraunces (a license document,
  not an asset entry).
- `licenses/` - one SIL Open Font License 1.1 text per family used by the
  `editorial-calmo` style-tile revisions.

The revision fonts are preview-only; the app does not load them. Each is a
latin subset with a single weight:

| File                                         | Family                     | Weight             | Used by                  |
| -------------------------------------------- | -------------------------- | ------------------ | ------------------------ |
| `archivo-latin-600.woff2`                    | Archivo                    | 600                | R1 display               |
| `public-sans-latin-400.woff2`                | Public Sans                | 400                | R1-R4 body and labels    |
| `instrument-serif-latin-400.woff2`           | Instrument Serif           | 400                | R2 display               |
| `schibsted-grotesk-latin-600.woff2`          | Schibsted Grotesk          | 600                | R3 display               |
| `hanken-grotesk-latin-400.woff2`             | Hanken Grotesk             | 400                | R3 body                  |
| `ibm-plex-mono-latin-500.woff2`              | IBM Plex Mono              | 500                | R3 labels and data       |
| `atkinson-hyperlegible-next-latin-400.woff2` | Atkinson Hyperlegible Next | 400                | R4 display, body, labels |
| `newsreader-latin-500.woff2`                 | Newsreader                 | 500 (optical size) | R5 display               |
| `instrument-sans-latin-400.woff2`            | Instrument Sans            | 400                | R5 body and labels       |

Record family, weight, style, format, license, and source in `../manifest.json`.
Fallback stacks live in `tokens/typography.json`. Do not commit unlicensed or
personal copies of commercial fonts.
