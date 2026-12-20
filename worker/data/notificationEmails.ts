import { newId } from '../domain/tokens'
import type { NotificationEmailKind } from '../../shared/types'

export type NotificationEmailStatus = 'pending' | 'sent' | 'failed' | 'unknown'

export interface DueNotificationEmailRow {
  id: string
  event_id: string
  kind: NotificationEmailKind
  status: NotificationEmailStatus
  idempotency_key: string
  attempt_number: number
  attempts: number
  recipient_email: string
  recipient_name: string
  subject_name: string | null
  event_title: string
  event_starts_at: string
  event_timezone: string
  event_cancelled_at: string | null
}

const INSERT_HEAD = `INSERT OR IGNORE INTO notification_email_deliveries
  (id, event_id, kind, recipient_user_id, subject_participant_id, status,
   idempotency_key, created_at, updated_at)`

/**
 * Queues one removal notice for the removed participant. The statement only
 * inserts when the participant really is removed at `removedAt`, so a batch
 * that lost the race queues nothing.
 */
export const enqueueParticipantRemovedStatement = (
  db: D1Database,
  input: { eventId: string; participantId: string; removedAt: string; now: string },
): D1PreparedStatement => {
  const id = newId()
  const key = `notification:participant-removed:${input.participantId}:${input.removedAt}`
  return db
    .prepare(
      `${INSERT_HEAD}
       SELECT ?, p.event_id, 'participant_removed', p.user_id, p.id, 'pending', ?, ?, ?
       FROM participants p
       WHERE p.id = ? AND p.event_id = ? AND p.status = 'removed' AND p.removed_at = ?`,
    )
    .bind(id, key, input.now, input.now, input.participantId, input.eventId, input.removedAt)
}

/** Queues one exit notice for the organizer of the event the participant left. */
export const enqueueParticipantLeftStatement = (
  db: D1Database,
  input: { eventId: string; participantId: string; removedAt: string; now: string },
): D1PreparedStatement => {
  const id = newId()
  const key = `notification:participant-left:${input.participantId}:${input.removedAt}`
  return db
    .prepare(
      `${INSERT_HEAD}
       SELECT ?, p.event_id, 'participant_left', e.organizer_id, p.id, 'pending', ?, ?, ?
       FROM participants p
       JOIN events e ON e.id = p.event_id
       WHERE p.id = ? AND p.event_id = ? AND p.status = 'removed' AND p.removed_at = ?`,
    )
    .bind(id, key, input.now, input.now, input.participantId, input.eventId, input.removedAt)
}

/**
 * Queues one cancellation notice per active non-organizer participant. The
 * deterministic key makes repeats a no-op even if this runs twice, and the
 * event timestamp guard means it only runs for this cancellation.
 */
export const enqueueCancellationNotificationsStatement = (
  db: D1Database,
  input: { eventId: string; cancelledAt: string; now: string },
): D1PreparedStatement =>
  db
    .prepare(
      `${INSERT_HEAD}
       SELECT lower(hex(randomblob(16))), p.event_id, 'event_cancelled', p.user_id, p.id,
              'pending',
              'notification:event-cancelled:' || p.event_id || ':' || p.id, ?, ?
       FROM participants p
       WHERE p.event_id = ? AND p.status = 'accepted' AND p.role = 'participant'
         AND EXISTS (
           SELECT 1 FROM events e
           WHERE e.id = p.event_id AND e.cancelled_at = ?
         )`,
    )
    .bind(input.now, input.now, input.eventId, input.cancelledAt)

export const listDueNotificationEmails = async (
  db: D1Database,
  options: { now: string; eventId?: string; limit: number },
): Promise<DueNotificationEmailRow[]> => {
  const eventFilter = options.eventId ? 'AND d.event_id = ?' : ''
  const binds: Array<string | number> = [options.now]
  if (options.eventId) binds.push(options.eventId)
  binds.push(options.limit)

  const result = await db
    .prepare(
      `SELECT d.id,
              d.event_id,
              d.kind,
              d.status,
              d.idempotency_key,
              d.attempt_number,
              d.attempts,
              recipient.email AS recipient_email,
              recipient.name AS recipient_name,
              subject_user.name AS subject_name,
              e.title AS event_title,
              e.starts_at AS event_starts_at,
              e.timezone AS event_timezone,
              e.cancelled_at AS event_cancelled_at
       FROM notification_email_deliveries d
       JOIN users recipient ON recipient.id = d.recipient_user_id
       JOIN events e ON e.id = d.event_id
       LEFT JOIN participants p ON p.id = d.subject_participant_id
       LEFT JOIN users subject_user ON subject_user.id = p.user_id
       WHERE d.status = 'pending'
         AND (d.next_attempt_at IS NULL OR d.next_attempt_at <= ?)
         ${eventFilter}
       ORDER BY d.created_at ASC, d.id ASC
       LIMIT ?`,
    )
    .bind(...binds)
    .all<DueNotificationEmailRow>()

  return result.results
}

export const claimNotificationEmail = async (
  db: D1Database,
  row: { id: string; attempts: number },
  now: string,
  leaseUntil: string,
): Promise<number> => {
  const result = await db
    .prepare(
      `UPDATE notification_email_deliveries
       SET attempts = attempts + 1, last_attempt_at = ?, next_attempt_at = ?, updated_at = ?
       WHERE id = ?
         AND status = 'pending'
         AND attempts = ?
         AND (next_attempt_at IS NULL OR next_attempt_at <= ?)`,
    )
    .bind(now, leaseUntil, now, row.id, row.attempts, now)
    .run()
  return result.meta?.changes ?? 0
}

export const markNotificationEmailSent = async (
  db: D1Database,
  id: string,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `UPDATE notification_email_deliveries
       SET status = 'sent', last_error_code = NULL, next_attempt_at = NULL, updated_at = ?
       WHERE id = ?`,
    )
    .bind(now, id)
    .run()
}

export const markNotificationEmailFailed = async (
  db: D1Database,
  id: string,
  errorCode: string,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `UPDATE notification_email_deliveries
       SET status = 'failed', last_error_code = ?, next_attempt_at = NULL, updated_at = ?
       WHERE id = ?`,
    )
    .bind(errorCode, now, id)
    .run()
}

export const markNotificationEmailUnknown = async (
  db: D1Database,
  id: string,
  errorCode: string,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `UPDATE notification_email_deliveries
       SET status = 'unknown', last_error_code = ?, next_attempt_at = NULL, updated_at = ?
       WHERE id = ?`,
    )
    .bind(errorCode, now, id)
    .run()
}

export const markNotificationEmailPendingRetry = async (
  db: D1Database,
  id: string,
  input: { errorCode: string; nextAttemptAt: string; now: string },
): Promise<void> => {
  await db
    .prepare(
      `UPDATE notification_email_deliveries
       SET status = 'pending', last_error_code = ?, next_attempt_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(input.errorCode, input.nextAttemptAt, input.now, id)
    .run()
}
