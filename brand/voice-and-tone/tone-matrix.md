# Tone matrix

> Status: provisional. Examples come from the implemented UI.

| Context       | Tone                    | Formula                        | Example pattern                                                        |
| ------------- | ----------------------- | ------------------------------ | ---------------------------------------------------------------------- |
| Default       | Warm, direct            | Action + object                | `Criar convite`                                                        |
| Success       | Brief, specific         | What changed + result          | `Pista guardada.` / `Nomes sorteados.`                                 |
| Warning       | Clear, non-alarmist     | Risk + trigger + next step     | `Aguarde o prazo antes de sortear os nomes.`                           |
| Error         | Accountable, actionable | What failed + why + recovery   | `O e-mail não foi enviado. Compartilhe este link diretamente.`         |
| Empty state   | Encouraging, practical  | Why empty + one next step      | `Nenhum evento ainda` plus the create action                           |
| Destructive   | Explicit, cautious      | Object + consequence + confirm | `Revogar este link de convite? O destinatário não poderá mais usá-lo.` |
| Sealed reveal | Playful, brief          | Invitation + action            | `Abrir meu amigo secreto`                                              |
| Legal         | Direct, neutral         | Statement of fact              | Privacy and terms pages; no humor                                      |

Rules:

- Tone may adapt; personality and terminology must not.
- Never use humor in error, destructive, security, billing, or legal contexts.
- Never imply the user caused the failure unless they did.
- Pair tone with accessible state design: text, icon, focus, and programmatic association.
- Server messages stay in English; translate only the client-side text.
