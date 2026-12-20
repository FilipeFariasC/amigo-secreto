import { pruneExpiredAuthState } from '../auth/sessions'
import { eventsReadyToArchive, eventsReadyToPurge, markArchived, purgeEvent } from '../data/events'
import { addDays } from '../domain/time'
import { deliverDueAssignmentEmails } from '../email/assignment-delivery'
import { deliverDueNotificationEmails } from '../email/notification-delivery'
import type { Env } from '../env'
import { pruneRateLimitBuckets } from '../http/rate-limit'
import { buildEventSnapshot } from './snapshot'

/** Live visibility ends 90 days after the event starts. */
export const VISIBLE_DAYS = 90
/** Encrypted archive is kept for another 90 days, then deleted. */
export const ARCHIVE_DAYS = 90

const BATCH_LIMIT = 25

export interface RetentionReport {
  archived: number
  purged: number
  skipped: 'disabled' | 'missing_key' | null
}

const SSE_C_KEY_PATTERN = /^[0-9a-f]{64}$/i

const decodeSsecKey = (encoded: string | undefined): string | null => {
  if (!encoded) return null
  // The R2 Workers API takes SSE-C keys as a 64-character hexadecimal string.
  if (!SSE_C_KEY_PATTERN.test(encoded)) return null
  return encoded.toLowerCase()
}

const archiveKeyFor = (eventId: string): string => `events/${eventId}.json`

const archiveDueEvents = async (env: Env, now: Date, ssecKey: string): Promise<number> => {
  const cutoff = addDays(now, -VISIBLE_DAYS).toISOString()
  const events = await eventsReadyToArchive(env.DB, cutoff, BATCH_LIMIT)
  let archived = 0

  for (const event of events) {
    const archivedAt = now.toISOString()
    const snapshot = await buildEventSnapshot(env.DB, event, archivedAt)
    const objectKey = archiveKeyFor(event.id)

    await env.ARCHIVE.put(objectKey, JSON.stringify(snapshot), {
      httpMetadata: { contentType: 'application/json' },
      customMetadata: { eventId: event.id, schemaVersion: '3' },
      ssecKey,
    })

    await markArchived(env.DB, event.id, objectKey, archivedAt)
    archived += 1
  }

  return archived
}

const purgeDueEvents = async (env: Env, now: Date): Promise<number> => {
  const cutoff = addDays(now, -ARCHIVE_DAYS).toISOString()
  const events = await eventsReadyToPurge(env.DB, cutoff, BATCH_LIMIT)
  let purged = 0

  for (const event of events) {
    if (event.archive_key) {
      await env.ARCHIVE.delete(event.archive_key)
    }
    await purgeEvent(env.DB, event.id)
    purged += 1
  }

  return purged
}

export const runRetention = async (env: Env, now: Date): Promise<RetentionReport> => {
  await pruneExpiredAuthState(env, now)
  await pruneRateLimitBuckets(env.DB, now)

  try {
    const report = await deliverDueAssignmentEmails(env, { now, limit: 25 })
    if (report.attempted > 0 || report.failed > 0 || report.unknown > 0) {
      console.info(
        JSON.stringify({ level: 'info', event: 'assignment_email_retry_run', ...report }),
      )
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'assignment_email_retry_failed',
        name: error instanceof Error ? error.name : 'unknown',
      }),
    )
  }

  try {
    const report = await deliverDueNotificationEmails(env, { now, limit: 25 })
    if (report.attempted > 0 || report.failed > 0 || report.unknown > 0) {
      console.info(
        JSON.stringify({ level: 'info', event: 'notification_email_retry_run', ...report }),
      )
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'notification_email_retry_failed',
        name: error instanceof Error ? error.name : 'unknown',
      }),
    )
  }

  if (env.ARCHIVE_ENABLED !== 'true') {
    return { archived: 0, purged: 0, skipped: 'disabled' }
  }

  const ssecKey = decodeSsecKey(env.ARCHIVE_SSEC_KEY)
  if (!ssecKey) {
    // Never hide data we could not archive: visibility stays until a key exists.
    console.error(JSON.stringify({ level: 'error', event: 'archive_key_missing_or_invalid' }))
    return { archived: 0, purged: 0, skipped: 'missing_key' }
  }

  const archived = await archiveDueEvents(env, now, ssecKey)
  const purged = await purgeDueEvents(env, now)

  return { archived, purged, skipped: null }
}
