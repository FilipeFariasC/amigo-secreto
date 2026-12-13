# Privacy and retention

## Data inventory

| Data                                              | Where                 | Purpose                          | Retention                                       |
| ------------------------------------------------- | --------------------- | -------------------------------- | ----------------------------------------------- |
| Google subject (`sub`)                            | D1 `users`            | Stable identity                  | Until erasure request; not recycled             |
| Name, email                                       | D1 `users`            | Display, organizer communication | Same as event/account                           |
| Profile photo URL                                 | D1 `users`            | Show who is who                  | Same as account; image fetched from Google      |
| Session token hash                                | D1 `sessions`         | Authentication                   | 30 days, revoked on logout                      |
| OAuth state/nonce/PKCE                            | D1 `oauth_states`     | Login integrity                  | 10 minutes                                      |
| Event title, location, notes, UTC times, timezone | D1 `events`           | Run the exchange                 | Live 90 days after event start, archive 90 more |
| Invitation email (optional)                       | D1 `invitations`      | Organizer record                 | With event; tokens are hashed                   |
| Assignment relationships                          | D1 `assignments`      | Amigo Secreto result             | With event                                      |
| Encrypted event snapshot                          | R2 `events/<id>.json` | Historical record after hiding   | 90 days, then deleted                           |

No analytics, advertising pixels, tracking cookies, or third-party scripts are
used. The session cookie is the only cookie.

## Purposes and basis

- **Account and session:** operate the service you asked to use.
- **Event and assignment data:** produce and deliver the Amigo Secreto result.
- **Optional invitation email:** requested by the organizer when they enter an
  address.

The organizer decides who is invited and what event details are entered; that
content must be lawful and minimal. Do not enter special-category data,
children's data, or unnecessary personal details in titles, notes, or locations.

## Processors and transfers

| Processor                    | Role                  | Notes                                                                              |
| ---------------------------- | --------------------- | ---------------------------------------------------------------------------------- |
| Google                       | Identity provider     | OIDC claims; browser also loads the profile photo from `*.googleusercontent.com`   |
| Cloudflare                   | Hosting, D1, R2, logs | Data is processed in Cloudflare's network; check account jurisdiction requirements |
| Transactional email provider | Email delivery        | Reached only by the environment email Worker through a service binding             |

Profile images are loaded by the browser directly from Google with
`referrerpolicy="no-referrer"`. The image host sees the viewer's IP address and
the requested image URL.

## Retention and deletion

1. Event is visible for **90 days after it starts**.
2. The retention job archives a snapshot to R2 encrypted with SSE-C
   (AES-256) and hides the event from the app.
3. After **another 90 days**, the snapshot object and the event's D1 rows are
   deleted. User accounts and sessions are not deleted by event retention.
4. If archiving fails, the event stays visible (fail-safe: never hide data that
   was not archived).

Erasure/access requests: the MVP has no self-service export/delete. Handle
requests operationally: verify the requester, delete/export the user's account
and relevant events, and remove archive objects. The organizer may need to be
informed when shared event data is affected. Record the request and completion.

## Security controls relevant to privacy

- Raw invitation tokens are never stored; only SHA-256 hashes.
- Invitation tokens appear in URL paths, so restrict log retention/export and
  never attach them to analytics.
- API responses use `Cache-Control: no-store`; no personalized content is cached
  at the edge.
- Logs omit tokens, emails, photo URLs, and assignments.
- Archive objects are private, SSE-C encrypted, and never served by the app.
- Staging must not contain production personal data.

## Known risks / follow-ups

- SSE-C key loss destroys archive availability. Key custody, rotation, and
  destruction must be documented by the operator.
- Google photo URLs can change or stop resolving; the UI falls back to initials.
- Cloudflare request logs may capture invitation URLs if full-URL logging is
  enabled. Prefer minimal retention and check Logpush configuration.
- No DPIA has been produced. For large-scale or special-category use, complete
  one before production.
