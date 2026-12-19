# SEO metadata

Page-level metadata references canonical identity and assets. It does not repeat
organization facts.

## Sources

- Titles, descriptions, canonical URLs, and locale come from the page owner and
  must match visible content.
- Organization and brand JSON-LD is generated from `identity/organization.json`
  and `identity/brand.json` into `identity/schema-org.jsonld`.
- Images and alt text come from `assets/manifest.json`.
- Terminology comes from `voice-and-tone/terminology.md`.

## Rules

- One canonical URL per page; keep trailing slashes consistent.
- `hreflang` alternates cover every supported locale and include `x-default`.
- Open Graph and Twitter metadata use absolute HTTPS image URLs.
- Do not keyword-stuff titles or descriptions.
- Do not invent prices, availability, ratings, or claims.
- Validate rendered metadata, not only source templates.
- Verify previews in target platforms where available.

## Files

- `metadata-template.json` — reusable page metadata fields.
- `examples.json` — page-type examples referencing the template.
