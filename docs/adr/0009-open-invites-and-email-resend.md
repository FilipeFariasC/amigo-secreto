# ADR 0009 — Reusable open invitations and invitation email resend

- Status: accepted
- Date: 2026-12-16

## Context

Organizers need a single shareable link for a group (for example, posted in a
chat) without creating one single-use link per person. The existing invitation
table already stores one token hash and the deadline; a new table would
duplicate lifecycle rules. Organizers also need to recover when an invitation
email is lost or fails, but repeated sends must not spam the recipient or reuse
FMail idempotency keys.

## Decision

- Migration `0006` adds `invitations.kind` (`personal` | `open`, default
  `personal`), `email_last_attempt_at`, and `email_attempts`. A partial unique
  index allows at most one active open link per event.
- An open link never sets `consumed_at`. Any signed-in non-member can accept it
  while the event is collecting and the invitation deadline has not passed.
  Repeated acceptance by the same user is idempotent. Removed participants are
  blocked on open links; a single-use personal invitation can reinstate them.
- An open link cannot carry an email address and is never sent by FMail.
- Invitation email resend is an organizer-only endpoint. It allows a send after
  `sent` or `failed`, but only six hours after the previous attempt. The
  response reports `email_resend_cooldown` with `resendAvailableAt`.
- Each resend generates a new token and idempotency key
  (`invitation:<id>:<attempt>`). The old link stops working; this avoids
  storing the raw token and avoids FMail returning a duplicate `SENT` without
  delivering a new message.
- The UI requires a confirmation modal before a resend and shows a live
  cooldown countdown.

## Consequences

- The invitation table remains the single source of truth for both link types;
  no second table and no new token storage are needed.
- A resend invalidates the previous link, so the organizer must share the new
  email/link if the first one was lost.
- Removed members cannot bypass an organizer's removal through a shared link.
- Open links do not extend the deadline: they expire with the event's
  invitation deadline and close when the event leaves `collecting`.
