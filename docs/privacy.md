# Privacy and retention

Public-facing legal text (pt-BR) lives in the SPA at `/privacy` and
`/terms`, linked from the footer. Those pages are a product draft, not legal
advice. This document is the technical privacy and data-protection reference for
engineers and operators.

Controller/operator: Filipe Farias Chagas, individual creator in João Pessoa,
Paraíba, Brazil. Privacy contact: `contato@filipefariasc.dev`. Last updated:
2026-12-28.

## Data inventory

| Data                                                                      | Where                              | Purpose                                                              | Retention                                                    |
| ------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| Login identity (`provider`, `provider_subject`)                           | D1 `auth_identities`               | Stable identity, provider-neutral                                    | Until erasure request; not recycled                          |
| Legacy Google subject (`google_sub`)                                      | D1 `users`                         | Rollback compatibility only                                          | Same as account; removed in a later contract migration       |
| Name, e-mail, verified-e-mail flag                                        | D1 `users`                         | Display, organizer communication                                     | Same as event/account                                        |
| Profile photo URL                                                         | D1 `users`                         | Show who is who                                                      | Same as account; image fetched from Google                   |
| Session token hash                                                        | D1 `sessions`                      | Authentication                                                       | 30 days production; 6 hours staging; revoked on logout       |
| OAuth state/nonce/PKCE                                                    | D1 `oauth_states`                  | Login integrity                                                      | 10 minutes                                                   |
| Rate-limit counters                                                       | D1 `rate_limit_buckets`            | Abuse prevention                                                     | 24 hours; keys are SHA-256 digests, never raw IPs or e-mails |
| Cloudflare Access JWT (`Cf-Access-Jwt-Assertion`)                         | Request header only                | Staging edge access control                                          | Processed per request, not stored by the app                 |
| Event title, location, notes, UTC times, timezone, confirmation timestamp | D1 `events`                        | Run the exchange; organizer may update the schedule while collecting | Live 90 days after event start, archive 90 more              |
| Gift budget range (BRL, centavos)                                         | D1 `event_budgets`                 | Spending rule for the group                                          | With event                                                   |
| Wishlist/hint text (max 2,000 chars)                                      | D1 `participant_wishlists`         | Help choose gifts                                                    | With event; own hint always, others only with group hints on |
| Invitation email (optional)                                               | D1 `invitations`                   | Organizer record                                                     | With event; tokens are hashed                                |
| Assignment relationships                                                  | D1 `assignments`                   | Amigo Secreto result                                                 | With event; only the current revision is kept                |
| Assignment email outbox metadata                                          | D1 `assignment_email_deliveries`   | Delivery status, idempotency key, retry counters, error code         | With event; no addresses or names stored                     |
| Assignment email content (processed by FMail)                             | Outbound to FMail/provider         | Deliver each participant's own recipient name + event link           | Not stored by the app; FMail/provider retention applies      |
| Draw revision metadata                                                    | D1 `draw_revisions`                | Audit of post-draw redraw/repair (who, when, strategy, count)        | With event; superseded assignment pairs are not retained     |
| Participant removal reason                                                | D1 `participants`                  | Distinguish voluntary exit from organizer removal                    | With event                                                   |
| Notification email outbox metadata                                        | D1 `notification_email_deliveries` | Delivery status, idempotency key, retry counters, error code         | With event; no addresses or names stored                     |
| Notification email content (processed by FMail)                           | Outbound to FMail/provider         | Exit, removal, and cancellation notices                              | Not stored by the app; FMail/provider retention applies      |
| Encrypted event snapshot                                                  | R2 `events/<id>.json`              | Historical record after hiding                                       | 90 days, then deleted                                        |

No analytics, advertising pixels, tracking cookies, or third-party scripts are
used. The session cookie and the short-lived OAuth browser-binding cookie are
the only cookies; both are first-party and HttpOnly.

Only Google login and local development login are implemented today. The
provider-neutral structure (`auth_identities`) prepares for future providers
(such as Facebook login or e-mail one-time PINs) but does not collect or process
data for them yet. The public privacy policy must be updated before any future
provider is enabled. Accounts are not merged by e-mail across providers.

## Purposes and basis

- **Account and session:** operate the service you asked to use.
- **Event and assignment data:** produce and deliver the Amigo Secreto result.
- **Gift budget and hints:** help the group agree on a spending range and gift
  ideas. The organizer chooses whether the group list of hints is shown; the
  default is hidden. Your own hint is always visible to you, and the person who
  draws you sees it after the draw.
- **Optional invitation email:** requested by the organizer when they enter an
  address.
- **Assignment email:** after the organizer confirms the draw, send each
  participant only the name of the person they will gift, the event link, and
  event date/time through the environment FMail Worker. Before confirmation the
  assignment is already visible on the event page, but no assignment email is
  queued or sent. Wishlists and the full assignment map are never included.
- **Lifecycle notifications:** tell the organizer when someone leaves, tell a
  participant when the organizer removes them, and tell active participants
  (except the organizer) when the event is cancelled. These messages carry the
  event title/date and the recipient's own context only; they never reveal
  assignments. Removal, exit, and cancellation remain effective even if the
  email cannot be delivered.
- **Schedule changes:** the organizer may update the event timezone, start
  date/time, and invitation deadline while the event is collecting. The new
  values overwrite the previous ones (no history is kept), pending invitation
  expiry follows the new deadline, and no email is sent.
- **Draw confirmation:** the organizer's confirmation timestamp (`confirmed_at`)
  freezes the event and releases the assignment emails. Cancellation suppresses
  every pending assignment email; this is operational metadata, not a new
  personal-data category. Post-draw personal invitations created before
  confirmation stay valid until the event start (`starts_at`).

The organizer decides who is invited and what event details are entered; that
content must be lawful and minimal. Do not enter special-category data,
children's data, or unnecessary personal details in titles, notes, locations,
hints, or budget descriptions. Removed participants' hints are excluded from
event views; their rows remain until event purge.

## Processors and transfers

| Processor                    | Role                                  | Notes                                                                                                                                                          |
| ---------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google                       | Identity provider                     | OIDC claims; browser also loads the profile photo from `*.googleusercontent.com`                                                                               |
| Cloudflare                   | Hosting, D1, R2, logs, staging Access | Data is processed in Cloudflare's network; check account jurisdiction requirements. Access identity/audit logs are retained per Zero Trust settings.           |
| Transactional email provider | Email delivery                        | Reached by the environment FMail Worker via the app's RPC Service Binding for invitations, draw-result, and lifecycle emails; FMail/provider retention applies |

Profile images are loaded by the browser directly from Google with
`referrerpolicy="no-referrer"`. The image host sees the viewer's IP address and
the requested image URL.

When the organizer chooses “Compartilhar no WhatsApp”, the browser opens
`https://wa.me/` in a new tab with a prefilled message containing the event
title, deadline, organizer name, and invitation URL. This is a user-initiated
navigation, not a server-side integration: the app collects no phone numbers,
sends no request to WhatsApp, and stores no share history. The invitation token
is part of the message and is then processed by WhatsApp/Meta under its own
terms.

## Retention and deletion

1. Event is visible for **90 days after it starts**. Cancellation keeps the
   event available read-only to its members and does not change this schedule
   (`events.cancelled_at` is operational metadata kept until purge).
2. The retention job archives a snapshot (schema version 4, including the gift
   budget, accepted participants' hints, the confirmation timestamp, and the
   cancellation timestamp) to R2 encrypted with SSE-C (AES-256) and hides the
   event from the app.
3. After **another 90 days**, the snapshot object and the event's D1 rows
   (including `event_budgets`, `participant_wishlists`,
   `assignment_email_deliveries`, `notification_email_deliveries`, and
   `draw_revisions` operational metadata) are deleted. Superseded assignment
   pairs are deleted as soon as a redraw/repair commits, not at purge. User
   accounts and sessions are not deleted by event retention.
4. If archiving fails, the event stays visible (fail-safe: never hide data that
   was not archived).

Erasure/access requests: the MVP has no self-service export/delete. The public
policy directs data subjects to `contato@filipefariasc.dev`. Handle requests
operationally: verify the requester, delete/export the user's account, its
`auth_identities` rows, and relevant events, and remove archive objects. The
organizer may need to be informed when shared event data is affected. Record
the request and completion.

## Security controls relevant to privacy

- Raw invitation tokens are never stored; only SHA-256 hashes.
- Invitation tokens appear in URL paths, so restrict log retention/export and
  never attach them to analytics.
- API responses use `Cache-Control: no-store`; no personalized content is cached
  at the edge. The public SPA shell at `/` is cached for 5 minutes with
  `must-revalidate` and contains no user-specific HTML.
- Logs omit tokens, emails, names, photo URLs, wishlists, assignments, and
  email bodies.
- Invitation and assignment emails are branded HTML sent through FMail RPC with
  stable idempotency keys, escaped dynamic values, and no external images or
  tracking pixels; the receiver name stays out of the subject, and only the
  giver's own assignment is sent. Lifecycle notices use the same transport and
  escaping and never include an assignment.
- Wishlist text is rendered with Vue text interpolation only (no HTML or link
  previews), and the database enforces trimmed length limits.
- Archive objects are private, SSE-C encrypted, and never served by the app.
- Staging must not contain production personal data.
- Staging is gated by Cloudflare Access with a Google identity provider and an
  email allowlist; allowlist identities live in Cloudflare, not in the
  repository. The Worker verifies the Access JWT on every route and logs only a
  reason code, never the token or email.
- Production intentionally has no Cloudflare Access application because
  invitees are public; invitees authenticate to Amigo Secreto with Google and
  receive an opaque session cookie.
- App sessions last 30 days in production and 6 hours in staging, matching the
  staging Access session duration.

## Known risks / follow-ups

- SSE-C key loss destroys archive availability. Key custody, rotation, and
  destruction must be documented by the operator.
- Google photo URLs can change or stop resolving; the UI falls back to initials.
- Cloudflare request logs may capture invitation URLs if full-URL logging is
  enabled. Prefer minimal retention and check Logpush configuration.
- Cloudflare Zero Trust/Access logs may retain reviewer emails, login events,
  and source IPs for the staging hostname according to account settings.
  Restrict Zero Trust dashboard access, review retention, and keep staging
  allowlists minimal.
- Assignment emails share the giver's email/name and the receiver's name with
  FMail and its email provider for delivery; FMail/provider retention and
  suppression rules apply. TLS/protocol security is provided by the Cloudflare
  Service Binding and provider.
- Lifecycle emails share the recipient's email/name, the event title/date, and
  (for exit notices) the name of the participant who left with FMail and its
  provider; the same retention and suppression rules apply.
- WhatsApp sharing exposes the invitation bearer token to WhatsApp/Meta and to
  chat participants; anyone with the link can use it while the invitation is
  active. The app offers sharing only for active invitations and never logs the
  shared URL.
- No DPIA has been produced. For large-scale or special-category use, complete
  one before production.
