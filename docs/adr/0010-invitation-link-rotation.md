# ADR 0010 — Invitation link rotation and no resend after a rejected email

- Status: accepted
- Date: 2026-12-18
- Supersedes: the "resend after `failed`" clause of ADR 0009

## Context

Invitation tokens are stored only as SHA-256 hashes, so the raw link exists
only in the response that created (or resent) it. Organizers who lost that
response could not copy or share an active invitation again, and a personal
invitation whose email was rejected by FMail could be "resent" into the same
failure while keeping the recipient's address.

## Decision

- The resend endpoint accepts only invitations whose email status is `sent`.
  A `failed` invitation returns `409 email_delivery_rejected`; the organizer
  generates a new link and shares it manually instead.
- `EventInvitation.emailResendAvailableAt` is returned only for invitations
  that can actually be resent.
- A new organizer-only endpoint `POST
/api/events/:eventId/invitations/:invitationId/link` rotates the token of an
  active invitation (pending, not expired, event still collecting) and returns
  `{ invitation, token, url }`. It sends no email and allocates no FMail
  idempotency key.
- The UI offers "Gerar novo link" for active invitations. The returned link
  feeds the existing copy and WhatsApp share panel. When the invitation email
  was already delivered, the UI warns that the emailed link will stop working
  before rotating.

## Consequences

- Hash-only token storage and the "raw token returned once" property are
  preserved; no new secret or key is introduced.
- Rotation invalidates the previous link, including one already emailed. This
  is explicit and confirmed by the organizer.
- A rejected email is no longer retried; the organizer's path forward is a new
  link shared through another channel (email, WhatsApp, or chat).
- No migration is needed: the endpoint reuses `token_hash` and the existing
  invitation lifecycle columns.
