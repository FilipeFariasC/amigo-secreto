# Terminology

> Status: provisional. Derived from the implemented pt-BR UI.

Use one term per concept across product UI, email, docs, support, social assets, SEO metadata, and code identifiers where user-visible.

## Canonical terms

| Concept       | Use                                | Avoid                                   | Notes                                                       |
| ------------- | ---------------------------------- | --------------------------------------- | ----------------------------------------------------------- |
| Product       | `Amigo Secreto`                    | `Secret Santa` as the product name      | "Secret Santa" only as a game reference in explanatory copy |
| Design system | `Papel & Surpresa`                 | alternate styling without the ampersand | Identity name, not the product name                         |
| Event         | `evento`                           | `grupo`, `sala`                         | One event per exchange                                      |
| Participant   | `participante`                     | `usuário`, `membro` in UI               | `membro` is acceptable in technical docs                    |
| Organizer     | `organizador`                      | `admin`, `dono`                         | Role inside an event                                        |
| Invitation    | `convite`                          | `link mágico`                           | Personal single-use or open reusable link                   |
| Open link     | `link aberto`                      | `convite público`                       | Reusable until the deadline                                 |
| Draw          | `sorteio`                          | `rifa`                                  | Happens once, after the deadline                            |
| Assignment    | `amigo secreto` (the person drawn) | `par`, `alvo`                           | Each participant sees only their own                        |
| Wishlist hint | `pista`                            | `lista de desejos` in short UI          | Long form allowed in explanatory copy                       |
| Gift range    | `faixa de valores`                 | `orçamento` when it means the rule      | Optional BRL min/max                                        |
| Deadline      | `prazo`                            | `data limite`                           | Invitation acceptance deadline                              |

## Named entities

- Company/controller: `Filipe Farias Chagas`
- Brand: `Amigo Secreto`
- Identity system: `Papel & Surpresa`
- Tagline: `O segredo fica entre a gente.`
- Footer: `Amigo Secreto · amizade é tudo · © 2026 Filipe Farias Chagas`

## Deprecated names

| Deprecated                       | Replacement          | Migration note                    |
| -------------------------------- | -------------------- | --------------------------------- |
| `/painel` route                  | `/dashboard`         | Legacy path now returns not-found |
| `/privacidade`, `/termos` routes | `/privacy`, `/terms` | Legacy paths now return not-found |

## Naming rules

- Use title case only for proper names; use sentence case for UI labels.
- Keep product names uninflected; do not add plural `s` to a product name.
- Do not rename features for campaigns without a product decision.
- Record locale-specific exceptions here, not in individual templates.
