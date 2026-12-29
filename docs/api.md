# HTTP API

Same-origin JSON. Session: `HttpOnly`, `SameSite=Lax` cookie. Mutations require:

```
Origin: <APP_ORIGIN or allowed extra origin>
Content-Type: application/json
```

This applies to every mutation, including bodyless `DELETE` requests.

Errors use `application/problem+json`:

```json
{
  "type": "https://amigo-secreto.local/problems/validation_failed",
  "title": "Bad Request",
  "status": 400,
  "detail": "Please fix the highlighted fields.",
  "code": "validation_failed",
  "fields": { "title": "Give the event a title." }
}
```

All API responses are `Cache-Control: no-store`.

Abuse limits return `429` with `code: "rate_limited"` and a `Retry-After`
header in seconds. Limits are per IP for anonymous endpoints and per user for
signed-in actions.

## Auth and session

| Method | Path                                    | Notes                                                          |
| ------ | --------------------------------------- | -------------------------------------------------------------- |
| GET    | `/api/config`                           | `environment`, `devLoginEnabled`, `googleLoginEnabled`, limits |
| GET    | `/api/health`                           | Liveness + server time                                         |
| GET    | `/api/me`                               | Current user; 401 when anonymous                               |
| POST   | `/api/auth/dev`                         | Dev-only login (`email`, `name`); disabled in production       |
| GET    | `/api/auth/google/start?returnTo=/path` | 302 to Google; sets a short-lived HttpOnly binding cookie      |
| GET    | `/api/auth/google/callback`             | Requires that binding cookie; sets session, redirects          |
| POST   | `/api/auth/logout`                      | Revokes the session, clears cookie                             |

## Events

| Method | Path                                               | Role        | Notes                                                                                                         |
| ------ | -------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/events`                                      | member      | Events the user participates in, archived excluded                                                            |
| POST   | `/api/events`                                      | user        | Create event; organizer membership created atomically                                                         |
| GET    | `/api/events/:eventId`                             | member      | Role-aware detail (invitations only for organizer)                                                            |
| POST   | `/api/events/:eventId/cancel`                      | organizer   | Soft-cancel; idempotent; revokes active invitations; queues notices; read-only afterwards                     |
| PATCH  | `/api/events/:eventId/settings`                    | organizer   | `{ revealToOrganizer?, showGroupHints?, budget? }` while collecting only                                      |
| POST   | `/api/events/:eventId/reschedule`                  | organizer   | `{ timezone, startsAtLocal, deadlineLocal }` while collecting; syncs pending invitations; no email            |
| PUT    | `/api/events/:eventId/wishlist`                    | member      | Set/clear own wishlist (`{ content }`)                                                                        |
| POST   | `/api/events/:eventId/leave`                       | participant | Leave while collecting; organizer cannot leave; notifies the organizer                                        |
| DELETE | `/api/events/:eventId/participants/:participantId` | organizer   | Before the draw; organizer cannot be removed; queues a removal email                                          |
| POST   | `/api/events/:eventId/participants/remove`         | organizer   | Batch removal; `strategy` optional after the draw (`redraw`/`repair`); without it the draw becomes stale      |
| POST   | `/api/events/:eventId/draw`                        | organizer   | ≥4 accepted (deadline not required); revokes pending invitations; assignments visible; no email until confirm |
| POST   | `/api/events/:eventId/draw/resolve`                | organizer   | `{ strategy: "redraw"\|"repair" }` while provisional drawn; replaces assignments; no email                    |
| POST   | `/api/events/:eventId/confirm`                     | organizer   | Confirms the provisional draw; freezes the event; releases assignment emails; idempotent                      |
| POST   | `/api/events/:eventId/assignment-emails/retry`     | organizer   | After confirmation; verify and retry pending/failed emails                                                    |

Create body:

```json
{
  "title": "Christmas 2030",
  "description": "Optional",
  "location": "The living room",
  "timezone": "America/Sao_Paulo",
  "startsAtLocal": "2030-12-24T20:00",
  "deadlineLocal": "2030-12-20T20:00",
  "revealToOrganizer": false,
  "budget": { "minMinor": 5000, "maxMinor": 10000 }
}
```

Validation: deadline must be in the future and before the event start; timezone
must be a valid IANA zone; local time must exist (DST gaps rejected). `budget`
is optional/null; `minMinor` defaults to 0, `maxMinor` must be positive and at
least `minMinor`, both are safe integers in centavos up to `99_999_999`.
`currency` is always `BRL`.

`EventDetail` includes `budget` (`EventBudget | null`), each accepted
participant's `wishlist` (`string | null`; other participants' hints are only
included when the event has `showGroupHints` on, the viewer's own is always
included), `myAssignment` with `receiverWishlist` (for `drawn` and `confirmed`),
`confirmedAt`, `assignmentsStale`, and (for the organizer after confirmation)
`assignmentEmails`: `{ total, pending, sent, failed, unknown }` or `null`.
`PATCH /api/events/:eventId/settings` accepts `revealToOrganizer`,
`showGroupHints`, and/or `budget` (`null` clears it); omitted fields stay
unchanged. Both are organizer-only and return 409 `settings_locked` after the
draw.

`POST /api/events/:eventId/reschedule` replaces the schedule of a collecting
event and returns the updated `EventDetail`. Body:

```json
{
  "timezone": "America/Sao_Paulo",
  "startsAtLocal": "2030-12-24T20:00",
  "deadlineLocal": "2030-12-20T20:00"
}
```

Local wall times are interpreted in `timezone` (valid IANA zone; DST gaps are
rejected). The new event start must be in the future (`400 starts_at_in_past`
with `fields.startsAtLocal`), the deadline must be before the start (`400
deadline_after_event` with `fields.deadlineLocal`), and a changed deadline must
be in the future (`400 deadline_in_past` with `fields.deadlineLocal`). An
unchanged past deadline is accepted when only the event start moves, as long as
it stays before the new start. Errors: `403 organizer_only`, `404
event_not_found`, `409 event_cancelled`, `409 reschedule_closed` (event is
`drawing` or `drawn`), `410 event_archived`. Pending invitations (`consumed_at`
and `revoked_at` null) get `expires_at` equal to the new deadline in the same
atomic update, including links already expired by time; consumed and revoked
invitations never change. The endpoint sends no email and creates no
notification or assignment delivery rows. Submitting the current schedule is a
no-op (`200`, no write). `EventDetail.permissions.canReschedule` is true only
for the organizer of a collecting event.

`POST /api/events/:eventId/confirm` confirms a provisional draw. It is
organizer-only and allowed only when the event is `drawn` (not yet confirmed,
not cancelled, not archived) and the current assignments form one valid single
cycle over the current accepted participants. It returns the updated
`EventDetail` with `status: "confirmed"` and `confirmedAt` set. In one atomic
batch it revokes active invitations (`event_confirmed`), creates one pending
assignment-email delivery per assignment (`assignment-email:<assignmentId>:1`),
and attempts delivery in the background afterwards. No separate confirmation
email is sent. Repeating the request on an already confirmed event returns
`200` with no new rows or emails. Errors: `403 organizer_only`, `404
event_not_found`, `409 event_cancelled`, `409 confirmation_not_available`
(event is not a provisional draw), `409 assignment_structure_stale`
(participants changed after the draw; resolve first), `410 event_archived`.

A confirmed event is frozen: settings, reschedule, invitations, removal, exit,
draw, and resolve are rejected with their typed conflicts. Wishlist updates,
assignment-email retry, cancellation, and reading assignments remain allowed.
`EventDetail` adds `confirmedAt: string | null`, `assignmentsStale: boolean`,
and the permissions `canConfirm`, `canResolveAssignments`, and
`canRepairAssignments`.

`POST /api/events/:eventId/draw/resolve` accepts `{ "strategy": "redraw" }` or
`{ "strategy": "repair" }` while the draw is provisional (`drawn`, not
confirmed). It replaces the current assignments atomically, increments
`draw.revision`, records the superseded revision metadata in `draw_revisions`,
and never sends assignment emails (they are released by confirmation).
`redraw` requires at least four accepted participants and runs Sattolo again.
`repair` reconnects the existing cycle past removed participants and returns
`409 repair_not_possible` when anyone joined after the draw. Errors:
`400 validation_failed`, `403 organizer_only`, `404 event_not_found`,
`409 draw_not_completed` (no draw yet), `409 confirmation_not_available`
(already confirmed), `409 not_enough_participants`, `409 repair_not_possible`,
`409 draw_changed` (stale concurrent change).

`POST /api/events/:eventId/cancel` soft-cancels the event and returns the
updated `EventDetail` with `status: "cancelled"` and `permissions.canCancel:
false`. Active invitations are revoked with reason `event_cancelled`, accepted
members keep read-only access, and every event mutation afterwards returns `409
event_cancelled`. The first cancellation queues one notice per active
non-organizer participant (see “Notifications” below); repeating the request is
a no-op (200) and never queues a second round. Errors: `403 organizer_only`,
`404 event_not_found`, `410 event_archived`. `GET /api/events` keeps cancelled
events (status `cancelled`) until archival.

`PUT /api/events/:eventId/wishlist` accepts `{ "content": "..." }` (trimmed,
max 2,000 chars; empty clears). It edits only the caller's hint and returns the
updated `EventDetail`. Members can update after the draw until archival;
non-members and removed participants get 404.

### Participant exit and removal

`POST /api/events/:eventId/leave` lets an accepted non-organizer leave while the
event is `collecting`. It returns `204`, marks the membership removed, removes
event access, and queues an exit notice to the organizer. The organizer cannot
leave (`400 cannot_leave_organizer`) and must cancel instead. After the draw the
request returns `409 leave_closed`; on a cancelled event `409 event_cancelled`
takes precedence. Exited members can only return through a new invitation.

`POST /api/events/:eventId/participants/remove` is organizer-only and accepts:

```json
{ "participantIds": ["<uuid>"], "strategy": "repair" }
```

It removes 1..N accepted non-organizer participants and returns the updated
`EventDetail`. The batch is atomic: an unknown (`404 participant_not_found`),
duplicated (`400 duplicate_participants`), inactive (`409
participant_not_active`), or organizer (`400 cannot_remove_organizer`) id
changes nothing.

- While collecting, `strategy` must be omitted (`400 strategy_not_applicable`).
- While the draw is provisional (`drawn`, not confirmed), `strategy` is
  optional. With `redraw`, a new single-cycle draw is generated over every
  survivor (at least four survivors required, `409 not_enough_participants`
  otherwise); with `repair`, the current cycle is reconnected past the removed
  participants (`409 repair_not_possible` when someone joined after the draw).
  Both replace the current assignments and increment `draw.revision` without
  creating assignment emails. Without `strategy`, only the memberships are
  removed and the draw becomes stale (`assignmentsStale: true`), blocking
  confirmation until the organizer resolves it with `/draw/resolve`.
- Removal is not blocked by the minimum of four participants; the minimum
  applies only to drawing and redrawing.
- After confirmation every removal returns `409 removal_closed`.
- A concurrent draw, removal, or cancellation returns `409 draw_changed`;
  reload and retry.

`EventDetail.permissions.canLeave` is true for non-organizers while collecting
or while the draw is provisional. A participant who leaves after the draw makes
the draw stale in the same way as a removal; after confirmation leave returns
`409 leave_closed`.
`EventDetail.draw` carries `revision` (1 for the first draw) and `strategy`
(`initial`, `redraw`, or `repair`). `draws.event_id` stays unique: there is one
current draw row per event, and superseded revisions are recorded as metadata
in `draw_revisions` (no old assignment pairs are retained).

### Notifications

Participant exit, organizer removal, and event cancellation queue lifecycle
emails through `notification_email_deliveries`: an exit notice to the
organizer, a removal notice to each removed participant, and one cancellation
notice per active non-organizer participant. The assignment emails use the
separate `assignment_email_deliveries` outbox and are released only when the
organizer confirms the draw. Cancellation marks pending assignment deliveries
non-deliverable in the same batch, and delivery queries ignore unconfirmed or
cancelled events.

Delivery is attempted in the background and retried by the daily cron. Domain
changes commit even when email is unavailable or rejected: the outbox row stays
`pending`/`failed`/`unknown` and is observable in logs. Messages contain only
the event title, date, the recipient's own context (and, for exit notices, the
name of the participant who left); they never contain assignments, wishlists,
or other participants' secrets. Outbox rows are deleted when the event is
purged.

## Invitations

| Method | Path                                                   | Role          | Notes                                                                     |
| ------ | ------------------------------------------------------ | ------------- | ------------------------------------------------------------------------- |
| POST   | `/api/events/:eventId/invitations`                     | organizer     | `{ email?: string, kind?: "personal"\|"open" }`; raw token + URL once     |
| GET    | `/api/events/:eventId/invitations`                     | organizer     | Statuses: pending/accepted/revoked/expired                                |
| POST   | `/api/events/:eventId/invitations/:invitationId/email` | organizer     | Resend an invitation email after the cooldown                             |
| POST   | `/api/events/:eventId/invitations/:invitationId/link`  | organizer     | Rotate the token of an active invitation (no email); raw token + URL once |
| DELETE | `/api/events/:eventId/invitations/:invitationId`       | organizer     | Revoke a pending invitation                                               |
| GET    | `/api/invitations/:token`                              | authenticated | Preview; never consumes; revokes if already a member                      |
| POST   | `/api/invitations/:token/accept`                       | authenticated | Consumes atomically; 409 if already used/member                           |

Preview statuses: `open`, `already_participant`, `removed`, `expired`,
`revoked`, `consumed`, `closed`, `cancelled`. `cancelled` takes precedence: a
token whose event was cancelled reports it even when the invitation is revoked,
expired, or the event was later archived. A confirmed event reports `closed`.
The preview includes the event `budget` (so invitees see the spending rule
before accepting), uses the invitation's own expiry as `deadline`, and never
includes participant wishlists or participant lists.

Invitation responses include `kind` (`personal` by default) and
`emailDelivery`: `not_requested` when created without an email, `disabled` when
email transport is not configured (no send is attempted), `sent`, or `failed`.
The invitation is created in every case and the raw `url` is returned once;
when `disabled`, the UI shows the link-only fallback.

A `personal` link is single-use and may carry an email. An `open` link cannot
carry an email, is reusable by any signed-in non-member until the invitation
deadline, and cannot reactivate a removed participant. There is at most one
active open link per event. Open links never appear in email delivery state.

While a draw is provisional (`drawn`, not yet confirmed), the organizer may
create only `personal` invitations. They expire at the event start
(`starts_at`), may be rotated and resent, and finish with reason `event_confirmed`
when the organizer confirms the draw. Open links cannot be created, rotated, or
used after the draw. Accepting a post-draw personal invitation adds or reactivates
the participant (no assignment email is sent) and makes the draw stale until the
organizer resolves it. Before the draw, invitations expire at `invitation_deadline`.

Resend is allowed only for personal invitations with an email whose delivery
status is `sent`, and only six hours after the last attempt. The response
includes the new token/URL, the refreshed invitation, and a new
`emailResendAvailableAt`. Each attempt uses a new idempotency key; the previous
link stops working. Cooldown violations return `409 email_resend_cooldown` with
`fields.resendAvailableAt`. An invitation whose email was `failed` returns
`409 email_delivery_rejected`: generate a new link and share it instead.

`POST /api/events/:eventId/invitations/:invitationId/link` rotates the token of
an active invitation (pending, not expired, event collecting or provisional drawn)
without sending email. The response is `{ invitation, token, url }`; the previous
link stops working. Errors: `403 organizer_only`, `404 invitation_not_found`, `409
invitation_not_available` (used or revoked), `409 invitations_closed` (event
confirmed, closed, or deadline passed), `410 invitation_expired`.

In local development only (`APP_ENV=development`),
`GET /api/dev/email-previews` lists messages captured by `dev/fmail-stub` and
`GET /api/dev/email-previews/:previewId` returns one message; both return 404
in every other environment.

Important responses:

| Status | Code                                | Meaning                                                |
| ------ | ----------------------------------- | ------------------------------------------------------ |
| 400    | `email_not_available`               | Resend requested without an eligible email             |
| 400    | `open_invitation_email_not_allowed` | Open link cannot carry an email                        |
| 409    | `invitation_consumed`               | Token already used by someone else                     |
| 409    | `already_participant`               | Caller is already an accepted member                   |
| 409    | `event_not_collecting`              | Event no longer accepts participants                   |
| 409    | `open_invitation_exists`            | Event already has an active open link                  |
| 409    | `removed_from_event`                | Open link cannot reinstate a removed member            |
| 409    | `email_resend_cooldown`             | Fewer than six hours since the last attempt            |
| 409    | `email_delivery_rejected`           | Previous email attempt failed; rotate the link instead |
| 409    | `invitations_closed`                | Event closed or deadline passed for rotation           |
| 409    | `invitation_not_available`          | Invitation used or revoked                             |
| 410    | `event_cancelled`                   | The event was cancelled; accept is impossible          |
| 410    | `invitation_expired`                | Deadline passed or token expired                       |
| 410    | `invitation_revoked`                | Organizer revoked it                                   |
| 404    | `invitation_not_found`              | Unknown token                                          |
| 503    | `email_not_configured`              | Email binding/sender missing for resend                |

## Assignments

| Method | Path                               | Role      | Notes                                                |
| ------ | ---------------------------------- | --------- | ---------------------------------------------------- |
| GET    | `/api/events/:eventId/assignment`  | member    | Own recipient + `receiverWishlist`; 409 before       |
| GET    | `/api/events/:eventId/assignments` | organizer | Full map only when reveal was enabled; 403 otherwise |

Assignment map items use camelCase (`giverName`, `giverPictureUrl`,
`receiverName`, `receiverPictureUrl`).

## Assignment emails

The draw and any pre-confirmation redraw/repair create no delivery rows and send
no emails. `POST /api/events/:eventId/confirm` creates one pending delivery row
per current assignment and attempts delivery in the background through the
environment FMail RPC binding. Each participant receives only their own
recipient name plus the event link/date in a branded HTML email; wishlists and
the full map are never included. Replacing a provisional draw removes no sent
email: the new confirmation creates fresh rows for the latest assignments.

`POST /api/events/:eventId/assignment-emails/retry` is organizer-only and
requires the event to be confirmed (`drawn` with `confirmed_at`) and email
configuration (`EMAIL` binding + `EMAIL_FROM`) to exist. It prepares failed deliveries with a new idempotency
attempt, keeps the same idempotency key for pending/unknown deliveries, attempts
due sends, and returns `{ assignmentEmails }` counts only. Confirmation is a UI
safeguard; authorization is enforced by the endpoint. Errors: `403
organizer_only`, `404 event_not_found`, `409 draw_not_completed`, `503
email_not_configured`.

Staging only: when `ACCESS_REQUIRED=true`, requests that fail Cloudflare Access
JWT verification receive `403 access_denied` (problem+json) before routing,
including static routes. Production does not enable this check.

## Common status codes

| Status | Codes                                                                                                                                                                                                                                                                                                                                                                 |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `validation_failed`, `invalid_json`, `invalid_datetime`, `deadline_in_past`, `starts_at_in_past`, `deadline_after_event`, `cannot_remove_organizer`, `cannot_leave_organizer`, `duplicate_participants`, `strategy_not_applicable`                                                                                                                                    |
| 401    | `unauthenticated`                                                                                                                                                                                                                                                                                                                                                     |
| 403    | `access_denied`, `untrusted_origin`, `unsupported_media_type`, `organizer_only`, `organizer_reveal_disabled`                                                                                                                                                                                                                                                          |
| 404    | `not_found`, `event_not_found`, `participant_not_found`, `invitation_not_found`                                                                                                                                                                                                                                                                                       |
| 409    | `draw_in_progress`, `draw_already_completed`, `draw_not_completed`, `draw_changed`, `not_enough_participants`, `settings_locked`, `reschedule_closed`, `removal_closed`, `leave_closed`, `participant_not_active`, `invitations_closed`, `too_many_invitations`, `event_cancelled`, `confirmation_not_available`, `assignment_structure_stale`, `repair_not_possible` |
| 410    | `event_archived`, `event_cancelled`, `invitation_expired`, `invitation_revoked`                                                                                                                                                                                                                                                                                       |
| 500    | `internal_error` (no internals leaked; details logged without PII)                                                                                                                                                                                                                                                                                                    |
| 503    | `google_not_configured`, `dev_login_disabled`, `email_not_configured`                                                                                                                                                                                                                                                                                                 |

## Limits

- Max 100 accepted participants per draw; min 4 (counts the organizer; applies to drawing and redrawing only).
- Max 100 pending invitations per event.
- JSON bodies capped at 64 KB.
- Titles 120 chars, descriptions 2000, locations 200, emails 254.
- Wishlist content 2000 chars (trimmed); budget amounts are centavos in
  `0..99_999_999` with `maxMinor >= minMinor >= 0` and `maxMinor > 0` when set.
