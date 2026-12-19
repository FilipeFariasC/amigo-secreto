# Microcopy

> Status: provisional. Examples are taken from the implemented UI.

Microcopy is interface content. Treat it as part of the design system.

## Buttons

- `Começar um Amigo Secreto`
- `Criar um Amigo Secreto`
- `Criar convite` / `Criar link aberto`
- `Copiar link`
- `Compartilhar no WhatsApp`
- `Gerar novo link`
- `Reenviar e-mail`
- `Abrir meu amigo secreto`
- `Deixar uma pista`
- `Sortear nomes`

Avoid `OK`, `Enviar`, `Sim`, and `Continuar` when a specific action can be named.

## Labels and hints

- Labels describe the data: `E-mail`, `Prazo para aceitar convites`, `Faixa de valores`.
- Hints explain format or consequence: `Convites individuais são de uso único.`
- Never use placeholder text as the only label.
- Show the viewer's timezone only when it differs from the event timezone.

## Errors

Formula: **what happened → why → recovery**.

Examples:

```text
O e-mail não foi enviado. Compartilhe este link diretamente.
```

```text
Link aberto não readmite participantes removidos. Peça um convite individual ao organizador.
```

Do not expose stack traces, internal IDs, or blame the user. API messages stay in English and are mapped by the client.

## Confirmations

```text
Reenviar convite por e-mail?
Um novo link será gerado e o link anterior deixará de funcionar. O destinatário receberá o convite novamente.
```

```text
Revogar este link de convite? O destinatário não poderá mais usá-lo.
```

Use a specific label on the confirming button: `Reenviar e-mail`, `Revogar`.

## Empty states

```text
Nenhum evento ainda
```

Always pair the empty state with the next action.

## Notifications

Lead with the change: `Pista guardada.`, `Novo link gerado. O link anterior deixou de funcionar.`, `E-mail reenviado. O link do convite foi renovado.`
Keep the action close to the message.

## Localization notes

- Complete sentences with named placeholders.
- No concatenated fragments.
- Check plural, gender, and RTL variants with the `i18n` skill; the product is pt-BR only today.
