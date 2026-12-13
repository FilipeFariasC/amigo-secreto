# HTTP API

Same-origin JSON. Session: `HttpOnly`, `SameSite=Lax` cookie. Mutations require:

```
Origin: <APP_ORIGIN or allowed extra origin>
Content-Type: application/json
```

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

## Auth and session

| Method | Path                                    | Notes                                                          |
| ------ | --------------------------------------- | -------------------------------------------------------------- |
| GET    | `/api/config`                           | `environment`, `devLoginEnabled`, `googleLoginEnabled`, limits |
| GET    | `/api/health`                           | Liveness + server time                                         |
| GET    | `/api/me`                               | Current user; 401 when anonymous                               |
| POST   | `/api/auth/dev`                         | Dev-only login (`email`, `name`); disabled in production       |
| GET    | `/api/auth/google/start?returnTo=/path` | 302 to Google; safe same-site return path only                 |
| GET    | `/api/auth/google/callback`             | OAuth callback; sets session, redirects                        |
| POST   | `/api/auth/logout`                      | Revokes the session, clears cookie                             |

## Events

| Method | Path                                               | Role      | Notes                                                 |
| ------ | -------------------------------------------------- | --------- | ----------------------------------------------------- |
| GET    | `/api/events`                                      | member    | Events the user participates in, archived excluded    |
| POST   | `/api/events`                                      | user      | Create event; organizer membership created atomically |
| GET    | `/api/events/:eventId`                             | member    | Role-aware detail (invitations only for organizer)    |
| PATCH  | `/api/events/:eventId/settings`                    | organizer | `{ revealToOrganizer }` while collecting only         |
| DELETE | `/api/events/:eventId/participants/:participantId` | organizer | Before the draw; organizer cannot be removed          |
| POST   | `/api/events/:eventId/draw`                        | organizer | After deadline, ≥3 accepted; idempotent               |

Create body:

```json
{
  "title": "Christmas 2030",
  "description": "Optional",
  "location": "The living room",
  "timezone": "America/Sao_Paulo",
  "startsAtLocal": "2030-12-24T20:00",
  "deadlineLocal": "2030-12-20T20:00",
  "revealToOrganizer": false
}
```

Validation: deadline must be in the future and before the event start; timezone
must be a valid IANA zone; local time must exist (DST gaps rejected).

## Invitations

| Method | Path                                             | Role          | Notes                                                |
| ------ | ------------------------------------------------ | ------------- | ---------------------------------------------------- |
| POST   | `/api/events/:eventId/invitations`               | organizer     | `{ email?: string }`; returns raw token + URL once   |
| GET    | `/api/events/:eventId/invitations`               | organizer     | Statuses: pending/accepted/revoked/expired           |
| DELETE | `/api/events/:eventId/invitations/:invitationId` | organizer     | Revoke a pending invitation                          |
| GET    | `/api/invitations/:token`                        | authenticated | Preview; never consumes; revokes if already a member |
| POST   | `/api/invitations/:token/accept`                 | authenticated | Consumes atomically; 409 if already used/member      |

Preview statuses: `open`, `already_participant`, `removed`, `expired`,
`revoked`, `consumed`, `closed`.

Important responses:

| Status | Code                   | Meaning                              |
| ------ | ---------------------- | ------------------------------------ |
| 409    | `invitation_consumed`  | Token already used by someone else   |
| 409    | `already_participant`  | Caller is already an accepted member |
| 409    | `event_not_collecting` | Event no longer accepts participants |
| 410    | `invitation_expired`   | Deadline passed or token expired     |
| 410    | `invitation_revoked`   | Organizer revoked it                 |
| 404    | `invitation_not_found` | Unknown token                        |

## Assignments

| Method | Path                               | Role      | Notes                                                |
| ------ | ---------------------------------- | --------- | ---------------------------------------------------- |
| GET    | `/api/events/:eventId/assignment`  | member    | Own recipient after the draw; 409 before             |
| GET    | `/api/events/:eventId/assignments` | organizer | Full map only when reveal was enabled; 403 otherwise |

## Common status codes

| Status | Codes                                                                                                                                                                              |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `validation_failed`, `invalid_json`, `invalid_datetime`, `deadline_in_past`, `deadline_after_event`, `cannot_remove_organizer`                                                     |
| 401    | `unauthenticated`                                                                                                                                                                  |
| 403    | `untrusted_origin`, `unsupported_media_type`, `organizer_only`, `organizer_reveal_disabled`                                                                                        |
| 404    | `not_found`, `event_not_found`, `participant_not_found`, `invitation_not_found`                                                                                                    |
| 409    | `draw_in_progress`, `draw_already_completed`, `not_enough_participants`, `deadline_not_reached`, `settings_locked`, `removal_closed`, `invitations_closed`, `too_many_invitations` |
| 410    | `event_archived`, `invitation_expired`, `invitation_revoked`                                                                                                                       |
| 500    | `internal_error` (no internals leaked; details logged without PII)                                                                                                                 |

## Limits

- Max 100 accepted participants per draw; min 3.
- Max 100 pending invitations per event.
- JSON bodies capped at 64 KB.
- Titles 120 chars, descriptions 2000, locations 200, emails 254.
