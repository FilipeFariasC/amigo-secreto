import { MAX_PARTICIPANTS } from '../../shared/contracts'
import type { AssignmentEmailSummary } from '../../shared/types'
import {
  claimAssignmentEmail,
  findAssignmentEmailSummary,
  listDueAssignmentEmails,
  markAssignmentEmailFailed,
  markAssignmentEmailPendingRetry,
  markAssignmentEmailSent,
  markAssignmentEmailUnknown,
  prepareAssignmentEmailsForRetry,
} from '../data/assignmentEmails'
import type { Env } from '../env'
import { createEmailTransport } from './port'

export const MAX_ASSIGNMENT_EMAIL_ATTEMPTS = 5
export const ASSIGNMENT_EMAIL_LEASE_MS = 5 * 60 * 1000
const BASE_RETRY_DELAY_MS = 60 * 1000
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000

export interface AssignmentEmailDeliveryReport {
  attempted: number
  sent: number
  pending: number
  failed: number
  unknown: number
}

export const assignmentEmailRetryDelayMs = (attempts: number): number =>
  Math.min(BASE_RETRY_DELAY_MS * 2 ** Math.max(0, attempts - 1), MAX_RETRY_DELAY_MS)

const emptyReport = (): AssignmentEmailDeliveryReport => ({
  attempted: 0,
  sent: 0,
  pending: 0,
  failed: 0,
  unknown: 0,
})

const eventUrl = (env: Env, eventId: string): string =>
  `${env.APP_ORIGIN}/events/${encodeURIComponent(eventId)}`

export const deliverDueAssignmentEmails = async (
  env: Env,
  options: { now: Date; eventId?: string; limit?: number },
): Promise<AssignmentEmailDeliveryReport> => {
  const transport = createEmailTransport(env)
  if (!transport) return emptyReport()

  const nowIso = options.now.toISOString()
  const leaseUntil = new Date(options.now.getTime() + ASSIGNMENT_EMAIL_LEASE_MS).toISOString()
  const rows = await listDueAssignmentEmails(env.DB, {
    now: nowIso,
    ...(options.eventId ? { eventId: options.eventId } : {}),
    limit: options.limit ?? 25,
  })

  const report = emptyReport()

  for (const row of rows) {
    const claimed = await claimAssignmentEmail(env.DB, row, nowIso, leaseUntil)
    if (claimed === 0) continue
    report.attempted += 1

    const result = await transport.sendAssignment({
      idempotencyKey: row.idempotency_key,
      to: row.giver_email,
      giverName: row.giver_name,
      eventTitle: row.event_title,
      receiverName: row.receiver_name,
      eventUrl: eventUrl(env, row.event_id),
      startsAt: row.event_starts_at,
      timezone: row.event_timezone,
    })

    const attempts = row.attempts + 1

    if (result.outcome === 'sent') {
      await markAssignmentEmailSent(env.DB, row.assignment_id, nowIso)
      report.sent += 1
      continue
    }

    if (result.outcome === 'unknown') {
      await markAssignmentEmailUnknown(
        env.DB,
        row.assignment_id,
        result.errorCode ?? 'UNKNOWN',
        nowIso,
      )
      report.unknown += 1
      continue
    }

    if (result.outcome === 'failed') {
      await markAssignmentEmailFailed(
        env.DB,
        row.assignment_id,
        result.errorCode ?? 'FAILED',
        nowIso,
      )
      report.failed += 1
      continue
    }

    // Transport exceptions are not a definitive failure: keep retrying the
    // same idempotency key for a bounded number of attempts, then park as
    // unknown so manual reconciliation can reuse the same key safely.
    if (result.errorCode === 'TRANSPORT_ERROR' && attempts >= MAX_ASSIGNMENT_EMAIL_ATTEMPTS) {
      await markAssignmentEmailUnknown(env.DB, row.assignment_id, 'TRANSPORT_ERROR', nowIso)
      report.unknown += 1
      continue
    }

    // FMail PENDING is an in-progress idempotency record; keep the same key
    // and retry with capped backoff rather than creating a new key.
    const nextAttemptAt = new Date(
      options.now.getTime() + assignmentEmailRetryDelayMs(attempts),
    ).toISOString()
    await markAssignmentEmailPendingRetry(env.DB, row.assignment_id, {
      errorCode: result.errorCode ?? 'PENDING',
      nextAttemptAt,
      now: nowIso,
    })
    report.pending += 1
  }

  return report
}

export const retryEventAssignmentEmails = async (
  env: Env,
  eventId: string,
  now: Date,
): Promise<AssignmentEmailSummary> => {
  await prepareAssignmentEmailsForRetry(env.DB, eventId, now.toISOString())
  await deliverDueAssignmentEmails(env, { now, eventId, limit: MAX_PARTICIPANTS })
  return findAssignmentEmailSummary(env.DB, eventId)
}
