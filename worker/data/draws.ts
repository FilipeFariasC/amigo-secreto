import { markDrawnStatement } from './events'
import { enqueueParticipantRemovedStatement } from './notificationEmails'

export interface DrawRow {
  id: string
  event_id: string
  created_by: string
  created_at: string
  participant_count: number
  algorithm: string
  revision: number
  strategy: 'initial' | 'redraw' | 'repair'
  updated_at: string | null
}

export interface AssignmentRow {
  id: string
  draw_id: string
  event_id: string
  giver_participant_id: string
  receiver_participant_id: string
}

export interface AssignmentWithNames {
  giver_name: string
  giver_picture_url: string | null
  receiver_name: string
  receiver_picture_url: string | null
}

export interface NewDraw {
  id: string
  eventId: string
  createdBy: string
  now: string
  participantCount: number
  pairs: Array<{ giverParticipantId: string; receiverParticipantId: string }>
}

export const findDrawByEvent = async (db: D1Database, eventId: string): Promise<DrawRow | null> =>
  db.prepare('SELECT * FROM draws WHERE event_id = ?').bind(eventId).first<DrawRow>()

/**
 * Draw row, assignments, invitation revocation, and event status change are
 * committed together. Assignment emails are NOT queued or sent here: the
 * organizer releases them by confirming the draw (`confirmEventDraw`).
 * Unique constraints on draws.event_id and assignments make retries safe.
 */
export const commitDraw = async (db: D1Database, draw: NewDraw): Promise<void> => {
  const assignmentStatements = draw.pairs.map((pair) =>
    db
      .prepare(
        `INSERT INTO assignments
           (id, draw_id, event_id, giver_participant_id, receiver_participant_id)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        draw.id,
        draw.eventId,
        pair.giverParticipantId,
        pair.receiverParticipantId,
      ),
  )

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO draws
           (id, event_id, created_by, created_at, participant_count, algorithm,
            revision, strategy, updated_at)
         VALUES (?, ?, ?, ?, ?, 'sattolo-single-cycle', 1, 'initial', ?)`,
      )
      .bind(draw.id, draw.eventId, draw.createdBy, draw.now, draw.participantCount, draw.now),
    ...assignmentStatements,
    // Drawing closes the pre-draw invitations: unused links can no longer be
    // accepted. The organizer may create new personal invitations while the
    // draw is provisional (before confirmation).
    db
      .prepare(
        `UPDATE invitations SET revoked_at = ?, revoke_reason = 'event_drawn'
         WHERE event_id = ? AND consumed_at IS NULL AND revoked_at IS NULL`,
      )
      .bind(draw.now, draw.eventId),
    markDrawnStatement(db, draw.eventId, draw.now),
  ]

  await db.batch(statements)
}

export interface ConfirmDrawInput {
  eventId: string
  confirmedAt: string
  now: string
  expectedRevision: number
  expectedAcceptedCount: number
}

/**
 * Confirms the provisional draw in one guarded batch: the event gets
 * `confirmed_at`, active invitations are revoked, and one pending assignment
 * email delivery row is queued per current assignment. Every statement repeats
 * the confirmation timestamp guard, so a racing join, exit, resolve, cancel,
 * or duplicate confirmation leaves no partial rows. Returns the number of
 * event rows updated.
 */
export const confirmEventDraw = async (
  db: D1Database,
  input: ConfirmDrawInput,
): Promise<number> => {
  const results = await db.batch([
    db
      .prepare(
        `UPDATE events
            SET confirmed_at = ?, updated_at = ?
          WHERE id = ? AND status = 'drawn' AND confirmed_at IS NULL AND cancelled_at IS NULL
            AND EXISTS (
              SELECT 1 FROM draws WHERE event_id = ? AND revision = ?
            )
            AND (
              SELECT COUNT(*) FROM participants
              WHERE event_id = ? AND status = 'accepted'
            ) = ?`,
      )
      .bind(
        input.confirmedAt,
        input.now,
        input.eventId,
        input.eventId,
        input.expectedRevision,
        input.eventId,
        input.expectedAcceptedCount,
      ),
    db
      .prepare(
        `UPDATE invitations
            SET revoked_at = ?, revoke_reason = 'event_confirmed'
          WHERE event_id = ? AND consumed_at IS NULL AND revoked_at IS NULL
            AND EXISTS (SELECT 1 FROM events WHERE id = ? AND confirmed_at = ?)`,
      )
      .bind(input.now, input.eventId, input.eventId, input.confirmedAt),
    db
      .prepare(
        `INSERT INTO assignment_email_deliveries
           (assignment_id, event_id, status, idempotency_key, attempt_number, attempts,
            created_at, updated_at)
         SELECT a.id, a.event_id, 'pending', 'assignment-email:' || a.id || ':1', 1, 0, ?, ?
         FROM assignments a
         WHERE a.event_id = ?
           AND EXISTS (SELECT 1 FROM events WHERE id = ? AND confirmed_at = ?)
           AND NOT EXISTS (
             SELECT 1 FROM assignment_email_deliveries d WHERE d.assignment_id = a.id
           )`,
      )
      .bind(input.now, input.now, input.eventId, input.eventId, input.confirmedAt),
  ])

  return results[0]?.meta?.changes ?? 0
}

export const deleteDraw = async (db: D1Database, drawId: string): Promise<void> => {
  await db.batch([
    db.prepare('DELETE FROM assignments WHERE draw_id = ?').bind(drawId),
    db.prepare('DELETE FROM draws WHERE id = ?').bind(drawId),
  ])
}

export const listAssignments = async (
  db: D1Database,
  eventId: string,
): Promise<AssignmentWithNames[]> => {
  const result = await db
    .prepare(
      `SELECT giver_user.name AS giver_name,
              giver_user.picture_url AS giver_picture_url,
              receiver_user.name AS receiver_name,
              receiver_user.picture_url AS receiver_picture_url
       FROM assignments a
       JOIN participants giver ON giver.id = a.giver_participant_id
       JOIN users giver_user ON giver_user.id = giver.user_id
       JOIN participants receiver ON receiver.id = a.receiver_participant_id
       JOIN users receiver_user ON receiver_user.id = receiver.user_id
       WHERE a.event_id = ?
       ORDER BY giver_user.name ASC`,
    )
    .bind(eventId)
    .all<AssignmentWithNames>()
  return result.results
}

export const findAssignmentForParticipant = async (
  db: D1Database,
  eventId: string,
  participantId: string,
): Promise<{
  receiver_name: string
  receiver_picture_url: string | null
  receiver_wishlist: string | null
} | null> =>
  db
    .prepare(
      `SELECT receiver_user.name AS receiver_name,
              receiver_user.picture_url AS receiver_picture_url,
              wishlist.content AS receiver_wishlist
       FROM assignments a
       JOIN participants receiver ON receiver.id = a.receiver_participant_id
       JOIN users receiver_user ON receiver_user.id = receiver.user_id
       LEFT JOIN participant_wishlists wishlist ON wishlist.participant_id = receiver.id
       WHERE a.event_id = ? AND a.giver_participant_id = ?`,
    )
    .bind(eventId, participantId)
    .first<{
      receiver_name: string
      receiver_picture_url: string | null
      receiver_wishlist: string | null
    }>()

/** Current assignment edges as participant ids, in original cycle order. */
export const listAssignmentPairs = async (
  db: D1Database,
  eventId: string,
): Promise<Array<{ giver: string; receiver: string }>> => {
  const result = await db
    .prepare(
      `SELECT giver_participant_id AS giver, receiver_participant_id AS receiver
       FROM assignments
       WHERE event_id = ?
       ORDER BY id`,
    )
    .bind(eventId)
    .all<{ giver: string; receiver: string }>()
  return result.results
}

export interface SupersedeDrawInput {
  eventId: string
  expectedRevision: number
  /** Accepted participants before the removals, used as an optimistic guard. */
  expectedAcceptedCount: number
  /** Snapshot of the current draw before this batch overwrites it. */
  previousStrategy: 'initial' | 'redraw' | 'repair'
  previousParticipantCount: number
  createdBy: string
  now: string
  strategy: 'redraw' | 'repair'
  algorithm: string
  removedParticipantIds: string[]
  pairs: Array<{ giverParticipantId: string; receiverParticipantId: string }>
}

/**
 * Replaces the current draw with a new revision, optionally removing
 * participants in the same batch. Used while the draw is provisional only:
 * a confirmed event is frozen. Assignment emails are not queued here; they
 * are created when the organizer confirms the draw.
 *
 * Every statement is guarded on the revision transition, so a concurrent draw,
 * removal, resolve, confirmation, or cancellation makes the whole batch a
 * no-op instead of leaving a partially updated assignment graph.
 */
export const supersedeDraw = async (
  db: D1Database,
  input: SupersedeDrawInput,
): Promise<boolean> => {
  const nextRevision = input.expectedRevision + 1
  const removedCount = input.removedParticipantIds.length
  const remainingCount = input.expectedAcceptedCount - removedCount
  const removedPlaceholders = input.removedParticipantIds.map(() => '?').join(', ')
  const historyId = crypto.randomUUID()
  // Unique to this batch. Guards cannot use the revision alone: a stale
  // request can observe the revision another request just advanced to.
  const transitionId = crypto.randomUUID()

  const ownsTransition = `EXISTS (
    SELECT 1 FROM draws
    WHERE event_id = ? AND revision = ? AND last_transition_id = ?
  )`

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE draws
         SET revision = ?, strategy = ?, algorithm = ?, participant_count = ?,
             updated_at = ?, last_transition_id = ?
         WHERE event_id = ? AND revision = ?
           AND EXISTS (
             SELECT 1 FROM events
             WHERE id = ? AND status = 'drawn' AND confirmed_at IS NULL
               AND cancelled_at IS NULL
               AND (
                 SELECT COUNT(*) FROM participants
                 WHERE event_id = ? AND status = 'accepted'
               ) = ?
           )`,
      )
      .bind(
        nextRevision,
        input.strategy,
        input.algorithm,
        remainingCount,
        input.now,
        transitionId,
        input.eventId,
        input.expectedRevision,
        input.eventId,
        input.eventId,
        input.expectedAcceptedCount,
      ),
    db
      .prepare(
        `INSERT INTO draw_revisions
           (id, event_id, draw_id, revision, strategy, participant_count, created_by,
            created_at, superseded_at, superseded_by)
         SELECT ?, event_id, id, ?, ?, ?, created_by, created_at, ?, ?
         FROM draws
         WHERE event_id = ? AND revision = ? AND last_transition_id = ?`,
      )
      .bind(
        historyId,
        input.expectedRevision,
        input.previousStrategy,
        input.previousParticipantCount,
        input.now,
        input.createdBy,
        input.eventId,
        nextRevision,
        transitionId,
      ),
    db
      .prepare(
        `DELETE FROM assignment_email_deliveries
         WHERE event_id = ? AND ${ownsTransition}`,
      )
      .bind(input.eventId, input.eventId, nextRevision, transitionId),
    db
      .prepare(`DELETE FROM assignments WHERE event_id = ? AND ${ownsTransition}`)
      .bind(input.eventId, input.eventId, nextRevision, transitionId),
  ]

  if (removedCount > 0) {
    statements.push(
      db
        .prepare(
          `UPDATE participants
           SET status = 'removed', removed_at = ?, removal_reason = 'removed_by_organizer'
           WHERE event_id = ? AND id IN (${removedPlaceholders})
             AND status = 'accepted' AND role = 'participant'
             AND ${ownsTransition}
             AND (
               SELECT COUNT(*) FROM participants
               WHERE event_id = ? AND id IN (${removedPlaceholders})
                 AND status = 'accepted' AND role = 'participant'
             ) = ?`,
        )
        .bind(
          input.now,
          input.eventId,
          ...input.removedParticipantIds,
          input.eventId,
          nextRevision,
          transitionId,
          input.eventId,
          ...input.removedParticipantIds,
          removedCount,
        ),
      ...input.removedParticipantIds.map((participantId) =>
        enqueueParticipantRemovedStatement(db, {
          eventId: input.eventId,
          participantId,
          removedAt: input.now,
          now: input.now,
        }),
      ),
    )
  }

  input.pairs.forEach((pair) => {
    statements.push(
      db
        .prepare(
          `INSERT INTO assignments
             (id, draw_id, event_id, giver_participant_id, receiver_participant_id)
           SELECT ?, id, ?, ?, ?
           FROM draws
           WHERE event_id = ? AND revision = ? AND last_transition_id = ?
             AND EXISTS (
               SELECT 1 FROM participants
               WHERE id = ? AND event_id = ? AND status = 'accepted'
             )
             AND EXISTS (
               SELECT 1 FROM participants
               WHERE id = ? AND event_id = ? AND status = 'accepted'
             )`,
        )
        .bind(
          crypto.randomUUID(),
          input.eventId,
          pair.giverParticipantId,
          pair.receiverParticipantId,
          input.eventId,
          nextRevision,
          transitionId,
          pair.giverParticipantId,
          input.eventId,
          pair.receiverParticipantId,
          input.eventId,
        ),
    )
  })

  const results = await db.batch(statements)
  return (results[0]?.meta?.changes ?? 0) === 1
}
