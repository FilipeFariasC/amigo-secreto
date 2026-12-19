import { markDrawnStatement } from './events'

export interface DrawRow {
  id: string
  event_id: string
  created_by: string
  created_at: string
  participant_count: number
  algorithm: string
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
 * Draw row, assignments and event status change are committed together.
 * Unique constraints on draws.event_id and assignments make retries safe.
 */
export const commitDraw = async (db: D1Database, draw: NewDraw): Promise<void> => {
  const assignmentIds = draw.pairs.map(() => crypto.randomUUID())

  const assignmentStatements = draw.pairs.map((pair, index) =>
    db
      .prepare(
        `INSERT INTO assignments
           (id, draw_id, event_id, giver_participant_id, receiver_participant_id)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(
        assignmentIds[index],
        draw.id,
        draw.eventId,
        pair.giverParticipantId,
        pair.receiverParticipantId,
      ),
  )

  const deliveryStatements = assignmentIds.map((assignmentId) =>
    db
      .prepare(
        `INSERT INTO assignment_email_deliveries
           (assignment_id, event_id, status, idempotency_key, attempt_number, attempts,
            created_at, updated_at)
         VALUES (?, ?, 'pending', ?, 1, 0, ?, ?)`,
      )
      .bind(assignmentId, draw.eventId, `assignment-email:${assignmentId}:1`, draw.now, draw.now),
  )

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO draws (id, event_id, created_by, created_at, participant_count, algorithm)
         VALUES (?, ?, ?, ?, ?, 'sattolo-single-cycle')`,
      )
      .bind(draw.id, draw.eventId, draw.createdBy, draw.now, draw.participantCount),
    ...assignmentStatements,
    ...deliveryStatements,
    // Drawing closes the event: unused invitations can no longer be accepted.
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
