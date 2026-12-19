# Example: public landing page

> Status: provisional. Mirrors the implemented home page.

## Composition

1. Eyebrow: `Presentes entre amigos`
2. H1: `Quem vai presentear quem?`
3. Lead: `Reúna seu grupo, combine as pistas e o valor do presente, e deixe o sorteio em segredo. Cada pessoa abre só o próprio envelope — o resto fica entre a gente.`
4. Primary action: `Começar um Amigo Secreto`
5. Secondary: `Já tenho conta`
6. Note: `Login com Google · convites únicos · sorteio feito uma vez só`
7. Envelope illustration with `Pst… o segredo fica entre a gente.`

Below the hero: `Como funciona` in three step cards (`Convide o grupo`,
`Combine os detalhes`, `Sorteie uma vez`), then `Regras claras` and
`Privacidade primeiro` sections, ending with a final invitation to start.

## Layout rules

- Paper canvas with the grain texture at low opacity.
- Dashed gift-tag borders only on the hero envelope and step cards.
- One h1; sections use h2 with `aria-labelledby`.
- The hero actions wrap at 320px without horizontal scrolling.

## Metadata

- Title: `Amigo Secreto — Sorteio privado de presentes`
- Locale: `pt-BR`
- Robots: `noindex,nofollow` (the deployed app sets `X-Robots-Tag: noindex`)
- Open Graph image: none yet; see `assets/social/README.md`.

## Assets

- `assets/logos/amigo-secreto-logo.webp` in the header, decorative with the brand name beside it.
