import { MAX_PARTICIPANTS } from '../../shared/contracts'
import {
  claimNotificationEmail,
  listDueNotificationEmails,
  markNotificationEmailFailed,
  markNotificationEmailPendingRetry,
  markNotificationEmailSent,
  markNotificationEmailUnknown,
} from '../data/notificationEmails'
import type { Env } from '../env'
import { createEmailTransport } from './port'
import { emailRetryDelayMs } from './retry'

export const MAX_NOTIFICATION_EMAIL_ATTEMPTS = 5
export const NOTIFICATION_EMAIL_LEASE_MS = 5 * 60 * 1000

export interface NotificationEmailDeliveryReport {
  attempted: number
  sent: number
  pending: number
  failed: number
  unknown: number
}

const emptyReport = (): NotificationEmailDeliveryReport => ({
  attempted: 0,
  sent: 0,
  pending: 0,
  failed: 0,
  unknown: 0,
})

const eventUrl = (env: Env, eventId: string): string =>
  `${env.APP_ORIGIN}/events/${encodeURIComponent(eventId)}`

/**
 * Attempts due lifecycle notifications once. Delivery failures never undo the
 * membership or cancellation change that queued them; pending rows are retried
 * by the daily cron with the same idempotency key.
 */
export const deliverDueNotificationEmails = async (
  env: Env,
  options: { now: Date; eventId?: string; limit?: number },
): Promise<NotificationEmailDeliveryReport> => {
  const transport = createEmailTransport(env)
  if (!transport) return emptyReport()

  const nowIso = options.now.toISOString()
  const leaseUntil = new Date(options.now.getTime() + NOTIFICATION_EMAIL_LEASE_MS).toISOString()
  const rows = await listDueNotificationEmails(env.DB, {
    now: nowIso,
    ...(options.eventId ? { eventId: options.eventId } : {}),
    limit: options.limit ?? 25,
  })

  const report = emptyReport()

  for (const row of rows) {
    const claimed = await claimNotificationEmail(env.DB, row, nowIso, leaseUntil)
    if (claimed === 0) continue
    report.attempted += 1

    const result = await transport.sendNotification({
      idempotencyKey: row.idempotency_key,
      to: row.recipient_email,
      kind: row.kind,
      recipientName: row.recipient_name,
      subjectName: row.subject_name,
      eventTitle: row.event_title,
      actionUrl:
        row.kind === 'participant_removed'
          ? `${env.APP_ORIGIN}/dashboard`
          : eventUrl(env, row.event_id),
      startsAt: row.event_starts_at,
      timezone: row.event_timezone,
    })

    const attempts = row.attempts + 1

    if (result.outcome === 'sent') {
      await markNotificationEmailSent(env.DB, row.id, nowIso)
      report.sent += 1
      continue
    }

    if (result.outcome === 'unknown') {
      await markNotificationEmailUnknown(env.DB, row.id, result.errorCode ?? 'UNKNOWN', nowIso)
      report.unknown += 1
      continue
    }

    if (result.outcome === 'failed') {
      await markNotificationEmailFailed(env.DB, row.id, result.errorCode ?? 'FAILED', nowIso)
      report.failed += 1
      continue
    }

    if (result.errorCode === 'TRANSPORT_ERROR' && attempts >= MAX_NOTIFICATION_EMAIL_ATTEMPTS) {
      await markNotificationEmailUnknown(env.DB, row.id, 'TRANSPORT_ERROR', nowIso)
      report.unknown += 1
      continue
    }

    const nextAttemptAt = new Date(
      options.now.getTime() + emailRetryDelayMs(attempts),
    ).toISOString()
    await markNotificationEmailPendingRetry(env.DB, row.id, {
      errorCode: result.errorCode ?? 'PENDING',
      nextAttemptAt,
      now: nowIso,
    })
    report.pending += 1
  }

  return report
}

/** Bounded drain used right after an action and by the scheduled handler. */
export const deliverEventNotificationEmails = async (
  env: Env,
  eventId: string,
  now: Date,
): Promise<NotificationEmailDeliveryReport> =>
  deliverDueNotificationEmails(env, { now, eventId, limit: MAX_PARTICIPANTS })
