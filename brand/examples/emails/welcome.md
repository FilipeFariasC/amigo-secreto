# Example: invitation email

> Status: provisional. The file name is kept from the package template; the
> content documents the implemented invitation email instead of a welcome email.

## Header

- Subject: `Convite para o Amigo Secreto: {event title}`
- From: `EMAIL_FROM` with display name `Amigo Secreto`; must match FMail `ALLOWED_SENDERS`.
- Logo: none embedded; the wordmark is text to avoid blocked external images.

## Body

1. Greeting and organizer name from `voice-and-tone/voice.md`.
2. Event title, date/time with timezone, and acceptance deadline.
3. One primary action: accept the invitation through the link.
4. Footer: `Amigo Secreto · amizade é tudo`, copyright, and the reason the message was sent.

## Layout

- Table-based structure, inline styles, 600px content width.
- Paper background, forest header with a wax accent border.
- Georgia/serif display headings with system sans-serif body copy.
- Dashed gift-tag block for the key deadline information.
- Readable without images and in dark mode; plain-text alternative included.

## Trust

- No invented promotions or claims.
- No tracking pixels or external images.
- No personal data in URLs beyond the invitation token the message needs.
- SPF, DKIM, and DMARC are handled by the sending platform; BIMI is deferred to the `bimi` skill.

## Review

- [ ] Supported client matrix tested.
- [ ] Plain text matches HTML intent.
- [ ] Dark mode and blocked images reviewed.
- [ ] Escape every dynamic value; FMail does not sanitize caller HTML.
