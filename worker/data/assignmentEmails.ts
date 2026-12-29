import type { AssignmentEmailSummary } from '../../shared/types'

export type AssignmentEmailStatus = 'pending' | 'sent' | 'failed' | 'unknown'

interface StatusCountRow {
  status: AssignmentEmailStatus
  count: number
}

export interface DueAssignmentEmailRow {
  assignment_id: string
  event_id: string
  status: AssignmentEmailStatus
  idempotency_key: string
  attempt_number: number
  attempts: number
  giver_email: string
  giver_name: string
  receiver_name: string
  event_title: string
  event_starts_at: string
  event_timezone: string
}

export const emptyAssignmentEmailSummary = (): AssignmentEmailSummary => ({
  total: 0,
  pending: 0,
  sent: 0,
  failed: 0,
  unknown: 0,
})

export const findAssignmentEmailSummary = async (
  db: D1Database,
  eventId: string,
): Promise<AssignmentEmailSummary> => {
  const result = await db
    .prepare(
      `SELECT status, COUNT(*) AS count
       FROM assignment_email_deliveries
       WHERE event_id = ?
       GROUP BY status`,
    )
    .bind(eventId)
    .all<StatusCountRow>()

  const summary = emptyAssignmentEmailSummary()
  for (const row of result.results) {
    const count = Number(row.count)
    summary[row.status] = count
    summary.total += count
  }
  return summary
}

export const listDueAssignmentEmails = async (
  db: D1Database,
  options: { now: string; eventId?: string; limit: number },
): Promise<DueAssignmentEmailRow[]> => {
  const eventFilter = options.eventId ? 'AND d.event_id = ?' : ''
  const binds: Array<string | number> = [options.now]
  if (options.eventId) binds.push(options.eventId)
  binds.push(options.limit)

  const result = await db
    .prepare(
      `SELECT d.assignment_id,
              d.event_id,
              d.status,
              d.idempotency_key,
              d.attempt_number,
              d.attempts,
              giver_user.email AS giver_email,
              giver_user.name AS giver_name,
              receiver_user.name AS receiver_name,
              e.title AS event_title,
              e.starts_at AS event_starts_at,
              e.timezone AS event_timezone
       FROM assignment_email_deliveries d
       JOIN assignments a ON a.id = d.assignment_id
       JOIN participants giver ON giver.id = a.giver_participant_id
       JOIN users giver_user ON giver_user.id = giver.user_id
       JOIN participants receiver ON receiver.id = a.receiver_participant_id
       JOIN users receiver_user ON receiver_user.id = receiver.user_id
       JOIN events e ON e.id = d.event_id
       WHERE d.status = 'pending'
         AND e.confirmed_at IS NOT NULL
         AND e.cancelled_at IS NULL
         AND (d.next_attempt_at IS NULL OR d.next_attempt_at <= ?)
         ${eventFilter}
       ORDER BY d.created_at ASC, d.assignment_id ASC
       LIMIT ?`,
    )
    .bind(...binds)
    .all<DueAssignmentEmailRow>()

  return result.results
}

export const claimAssignmentEmail = async (
  db: D1Database,
  row: { assignment_id: string; attempts: number },
  now: string,
  leaseUntil: string,
): Promise<number> => {
  const result = await db
    .prepare(
      `UPDATE assignment_email_deliveries
       SET attempts = attempts + 1, last_attempt_at = ?, next_attempt_at = ?, updated_at = ?
       WHERE assignment_id = ?
         AND status = 'pending'
         AND attempts = ?
         AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
         AND EXISTS (
           SELECT 1 FROM events e
           WHERE e.id = assignment_email_deliveries.event_id
             AND e.confirmed_at IS NOT NULL AND e.cancelled_at IS NULL
         )`,
    )
    .bind(now, leaseUntil, now, row.assignment_id, row.attempts, now)
    .run()
  return result.meta?.changes ?? 0
}

export const markAssignmentEmailSent = async (
  db: D1Database,
  assignmentId: string,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `UPDATE assignment_email_deliveries
       SET status = 'sent', last_error_code = NULL, next_attempt_at = NULL, updated_at = ?
       WHERE assignment_id = ?`,
    )
    .bind(now, assignmentId)
    .run()
}

export const markAssignmentEmailFailed = async (
  db: D1Database,
  assignmentId: string,
  errorCode: string,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `UPDATE assignment_email_deliveries
       SET status = 'failed', last_error_code = ?, next_attempt_at = NULL, updated_at = ?
       WHERE assignment_id = ?`,
    )
    .bind(errorCode, now, assignmentId)
    .run()
}

export const markAssignmentEmailUnknown = async (
  db: D1Database,
  assignmentId: string,
  errorCode: string,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `UPDATE assignment_email_deliveries
       SET status = 'unknown', last_error_code = ?, next_attempt_at = NULL, updated_at = ?
       WHERE assignment_id = ?`,
    )
    .bind(errorCode, now, assignmentId)
    .run()
}

export const markAssignmentEmailPendingRetry = async (
  db: D1Database,
  assignmentId: string,
  input: { errorCode: string; nextAttemptAt: string; now: string },
): Promise<void> => {
  await db
    .prepare(
      `UPDATE assignment_email_deliveries
       SET status = 'pending', last_error_code = ?, next_attempt_at = ?, updated_at = ?
       WHERE assignment_id = ?`,
    )
    .bind(input.errorCode, input.nextAttemptAt, input.now, assignmentId)
    .run()
}

/**
 * Prepares a manual "verify and resend" pass:
 * - failed/error rows get a new attempt number + idempotency key;
 * - unknown/transport rows keep the same key and payload (FMail semantics);
 * - already-pending rows become immediately eligible;
 * - sent rows are untouched.
 *
 * Only a confirmed, non-cancelled event is prepared, so a racing cancellation
 * cannot requeue assignment mail.
 */
export const prepareAssignmentEmailsForRetry = async (
  db: D1Database,
  eventId: string,
  now: string,
): Promise<void> => {
  const eventGuard = `EXISTS (
    SELECT 1 FROM events e
    WHERE e.id = ? AND e.confirmed_at IS NOT NULL AND e.cancelled_at IS NULL
  )`

  await db.batch([
    db
      .prepare(
        `UPDATE assignment_email_deliveries
         SET status = 'pending',
             attempt_number = attempt_number + 1,
             attempts = 0,
             idempotency_key = 'assignment-email:' || assignment_id || ':' || (attempt_number + 1),
             last_error_code = NULL,
             next_attempt_at = ?,
             updated_at = ?
         WHERE event_id = ? AND status = 'failed' AND ${eventGuard}`,
      )
      .bind(now, now, eventId, eventId),
    db
      .prepare(
        `UPDATE assignment_email_deliveries
         SET status = 'pending',
             attempts = 0,
             last_error_code = NULL,
             next_attempt_at = ?,
             updated_at = ?
         WHERE event_id = ? AND status = 'unknown' AND ${eventGuard}`,
      )
      .bind(now, now, eventId, eventId),
    db
      .prepare(
        `UPDATE assignment_email_deliveries
         SET next_attempt_at = ?, updated_at = ?
         WHERE event_id = ? AND status = 'pending' AND ${eventGuard}`,
      )
      .bind(now, now, eventId, eventId),
  ])
}
