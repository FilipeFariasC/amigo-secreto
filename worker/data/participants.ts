import type { ParticipantRole, ParticipantStatus } from '../../shared/types'
import {
  enqueueParticipantLeftStatement,
  enqueueParticipantRemovedStatement,
} from './notificationEmails'

export interface ParticipantWithUser {
  id: string
  event_id: string
  user_id: string
  role: ParticipantRole
  status: ParticipantStatus
  joined_at: string
  removed_at: string | null
  removal_reason: 'left' | 'removed_by_organizer' | null
  name: string
  picture_url: string | null
  email: string
}

const SELECT_WITH_USER = `
  SELECT p.id, p.event_id, p.user_id, p.role, p.status, p.joined_at, p.removed_at,
         p.removal_reason, u.name, u.picture_url, u.email
  FROM participants p
  JOIN users u ON u.id = p.user_id
`

export const listAcceptedParticipants = async (
  db: D1Database,
  eventId: string,
): Promise<ParticipantWithUser[]> => {
  const result = await db
    .prepare(
      `${SELECT_WITH_USER}
       WHERE p.event_id = ? AND p.status = 'accepted'
       ORDER BY CASE p.role WHEN 'organizer' THEN 0 ELSE 1 END, p.joined_at ASC`,
    )
    .bind(eventId)
    .all<ParticipantWithUser>()
  return result.results
}

/** Every membership row of an event, including removed ones (organizer validation). */
export const listEventParticipants = async (
  db: D1Database,
  eventId: string,
): Promise<ParticipantWithUser[]> => {
  const result = await db
    .prepare(
      `${SELECT_WITH_USER}
       WHERE p.event_id = ?
       ORDER BY CASE p.role WHEN 'organizer' THEN 0 ELSE 1 END, p.joined_at ASC`,
    )
    .bind(eventId)
    .all<ParticipantWithUser>()
  return result.results
}

export const findMembership = async (
  db: D1Database,
  eventId: string,
  userId: string,
): Promise<ParticipantWithUser | null> =>
  db
    .prepare(`${SELECT_WITH_USER} WHERE p.event_id = ? AND p.user_id = ?`)
    .bind(eventId, userId)
    .first<ParticipantWithUser>()

export const findParticipant = async (
  db: D1Database,
  eventId: string,
  participantId: string,
): Promise<ParticipantWithUser | null> =>
  db
    .prepare(`${SELECT_WITH_USER} WHERE p.event_id = ? AND p.id = ?`)
    .bind(eventId, participantId)
    .first<ParticipantWithUser>()

export const countAcceptedParticipants = async (
  db: D1Database,
  eventId: string,
): Promise<number> => {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS count FROM participants WHERE event_id = ? AND status = 'accepted'",
    )
    .bind(eventId)
    .first<{ count: number }>()
  return row?.count ?? 0
}

/**
 * Membership changes are allowed while the event is collecting or while the
 * draw is provisional (raw `drawn`, not yet confirmed). This serializes them
 * with the draw claim: once the draw flips the event to `drawing`, no
 * participant can be added or removed mid-draw, and a confirmed event is
 * frozen.
 */
const MEMBERSHIP_EVENT_GUARD = `(status = 'collecting' OR (status = 'drawn' AND confirmed_at IS NULL))`

export const insertParticipant = async (
  db: D1Database,
  input: { id: string; eventId: string; userId: string; role: ParticipantRole; now: string },
): Promise<number> => {
  const result = await db
    .prepare(
      `INSERT INTO participants (id, event_id, user_id, role, status, joined_at)
       SELECT ?, ?, ?, ?, 'accepted', ?
       WHERE EXISTS (
         SELECT 1 FROM events
         WHERE id = ? AND ${MEMBERSHIP_EVENT_GUARD} AND cancelled_at IS NULL
       )`,
    )
    .bind(input.id, input.eventId, input.userId, input.role, input.now, input.eventId)
    .run()
  return result.meta?.changes ?? 0
}

/**
 * Removes one participant and queues their removal notice. Allowed while
 * collecting or while the draw is provisional; after confirmation the event is
 * frozen.
 */
export const removeParticipant = async (
  db: D1Database,
  eventId: string,
  participantId: string,
  now: string,
): Promise<number> => {
  const results = await db.batch([
    db
      .prepare(
        `UPDATE participants SET status = 'removed', removed_at = ?,
                removal_reason = 'removed_by_organizer'
         WHERE id = ? AND event_id = ? AND status = 'accepted' AND role = 'participant'
           AND EXISTS (
             SELECT 1 FROM events
             WHERE id = ? AND ${MEMBERSHIP_EVENT_GUARD} AND cancelled_at IS NULL
           )`,
      )
      .bind(now, participantId, eventId, eventId),
    enqueueParticipantRemovedStatement(db, { eventId, participantId, removedAt: now, now }),
  ])
  return results[0]?.meta?.changes ?? 0
}

/**
 * Removes a batch without touching the draw. The count guard makes the single
 * UPDATE all-or-nothing: if any id is not an accepted non-organizer
 * participant, nothing is removed. Notification rows are inserted only when
 * the removal really happened.
 */
export const removeParticipantsWithoutRedraw = async (
  db: D1Database,
  input: { eventId: string; participantIds: string[]; now: string },
): Promise<number> => {
  const placeholders = input.participantIds.map(() => '?').join(', ')
  const count = input.participantIds.length

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE participants SET status = 'removed', removed_at = ?,
                removal_reason = 'removed_by_organizer'
         WHERE event_id = ? AND id IN (${placeholders})
           AND status = 'accepted' AND role = 'participant'
           AND EXISTS (
             SELECT 1 FROM events
             WHERE id = ? AND ${MEMBERSHIP_EVENT_GUARD} AND cancelled_at IS NULL
           )
           AND (
             SELECT COUNT(*) FROM participants
             WHERE event_id = ? AND id IN (${placeholders})
               AND status = 'accepted' AND role = 'participant'
           ) = ?`,
      )
      .bind(
        input.now,
        input.eventId,
        ...input.participantIds,
        input.eventId,
        input.eventId,
        ...input.participantIds,
        count,
      ),
    ...input.participantIds.map((participantId) =>
      enqueueParticipantRemovedStatement(db, {
        eventId: input.eventId,
        participantId,
        removedAt: input.now,
        now: input.now,
      }),
    ),
  ]

  const results = await db.batch(statements)
  return results[0]?.meta?.changes ?? 0
}

/** Lets a non-organizer leave while collecting or provisional drawn and queues the organizer notice. */
export const leaveEvent = async (
  db: D1Database,
  input: { eventId: string; participantId: string; now: string },
): Promise<number> => {
  const results = await db.batch([
    db
      .prepare(
        `UPDATE participants SET status = 'removed', removed_at = ?, removal_reason = 'left'
         WHERE id = ? AND event_id = ? AND status = 'accepted' AND role = 'participant'
           AND EXISTS (
             SELECT 1 FROM events
             WHERE id = ? AND ${MEMBERSHIP_EVENT_GUARD} AND cancelled_at IS NULL
           )`,
      )
      .bind(input.now, input.participantId, input.eventId, input.eventId),
    enqueueParticipantLeftStatement(db, {
      eventId: input.eventId,
      participantId: input.participantId,
      removedAt: input.now,
      now: input.now,
    }),
  ])
  return results[0]?.meta?.changes ?? 0
}

export const reactivateParticipant = async (
  db: D1Database,
  eventId: string,
  participantId: string,
): Promise<number> => {
  const result = await db
    .prepare(
      `UPDATE participants SET status = 'accepted', removed_at = NULL, removal_reason = NULL
       WHERE id = ? AND event_id = ? AND status = 'removed'
         AND EXISTS (
           SELECT 1 FROM events
           WHERE id = ? AND ${MEMBERSHIP_EVENT_GUARD} AND cancelled_at IS NULL
         )`,
    )
    .bind(participantId, eventId, eventId)
    .run()
  return result.meta?.changes ?? 0
}
