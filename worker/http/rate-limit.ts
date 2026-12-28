import type { RequestContext } from '../context'
import { sha256Hex } from '../domain/tokens'
import { tooManyRequests } from './errors'

export interface RateLimitRule {
  /** Stable bucket family name; never contains user data. */
  name: string
  /** Requests allowed per fixed window. */
  limit: number
  /** Window length in seconds. */
  windowSeconds: number
}

/**
 * Limits are meant to stop scripted abuse (state-row flooding, e-mail spam,
 * token guessing) while staying out of one person's way. Anonymous endpoints
 * are limited per IP; signed-in actions are limited per user.
 */
export const RATE_LIMITS = {
  authStart: { name: 'auth_start', limit: 20, windowSeconds: 10 * 60 },
  authCallback: { name: 'auth_callback', limit: 30, windowSeconds: 10 * 60 },
  devLogin: { name: 'auth_dev_login', limit: 30, windowSeconds: 10 * 60 },
  invitationPreview: { name: 'invitation_preview', limit: 60, windowSeconds: 10 * 60 },
  invitationAccept: { name: 'invitation_accept', limit: 30, windowSeconds: 10 * 60 },
  createEvent: { name: 'event_create', limit: 10, windowSeconds: 60 * 60 },
  rescheduleEvent: { name: 'event_reschedule', limit: 20, windowSeconds: 60 * 60 },
  createInvitation: { name: 'invitation_create', limit: 30, windowSeconds: 60 * 60 },
  resendInvitationEmail: { name: 'invitation_email', limit: 30, windowSeconds: 60 * 60 },
  draw: { name: 'draw', limit: 10, windowSeconds: 60 * 60 },
  resolveDraw: { name: 'draw_resolve', limit: 10, windowSeconds: 60 * 60 },
  confirmDraw: { name: 'draw_confirm', limit: 20, windowSeconds: 60 * 60 },
  participantLeave: { name: 'participant_leave', limit: 10, windowSeconds: 60 * 60 },
  removeParticipants: { name: 'participant_remove', limit: 30, windowSeconds: 60 * 60 },
  retryAssignmentEmails: { name: 'assignment_email_retry', limit: 10, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateLimitRule>

/** Windows older than this are pruned by the daily retention job. */
const RETENTION_MS = 24 * 60 * 60 * 1000

export interface RateLimitDecision {
  allowed: boolean
  retryAfterSeconds: number
}

const windowStart = (now: Date, windowSeconds: number): number =>
  Math.floor(now.getTime() / (windowSeconds * 1000)) * windowSeconds * 1000

/**
 * Counts one request in the current fixed window.
 *
 * The upsert and read run in one D1 batch (a transaction), so concurrent
 * requests cannot lose increments. Fixed windows allow a burst at a window
 * boundary; that is accepted in exchange for one small row per subject.
 */
export const consumeRateLimit = async (
  db: D1Database,
  rule: RateLimitRule,
  subject: string,
  now = new Date(),
): Promise<RateLimitDecision> => {
  const start = windowStart(now, rule.windowSeconds)
  const key = `${rule.name}:${subject}`

  const [, read] = await db.batch([
    db
      .prepare(
        `INSERT INTO rate_limit_buckets (bucket_key, window_start, count)
         VALUES (?, ?, 1)
         ON CONFLICT (bucket_key, window_start) DO UPDATE SET count = count + 1`,
      )
      .bind(key, start),
    db
      .prepare('SELECT count FROM rate_limit_buckets WHERE bucket_key = ? AND window_start = ?')
      .bind(key, start),
  ])

  const row = read?.results?.[0] as { count?: number } | undefined
  const count = row?.count ?? 1
  const windowEndsAt = start + rule.windowSeconds * 1000
  const retryAfterSeconds = Math.max(1, Math.ceil((windowEndsAt - now.getTime()) / 1000))

  return { allowed: count <= rule.limit, retryAfterSeconds }
}

/**
 * Applies an IP-scoped limit. Cloudflare always sets `CF-Connecting-IP` on
 * deployed traffic; local development and tests have no client address, so
 * there is no meaningful bucket and the check is skipped.
 */
export const enforceIpRateLimit = async (
  context: RequestContext,
  rule: RateLimitRule,
): Promise<void> => {
  const address = context.request.headers.get('CF-Connecting-IP')?.trim()
  if (!address) return

  // Only a digest is stored: the bucket table must not become an address log.
  const subject = `ip:${await sha256Hex(address)}`
  const decision = await consumeRateLimit(context.env.DB, rule, subject)
  if (!decision.allowed) throw tooManyRequests(decision.retryAfterSeconds)
}

export const enforceUserRateLimit = async (
  context: RequestContext,
  rule: RateLimitRule,
  userId: string,
): Promise<void> => {
  const decision = await consumeRateLimit(context.env.DB, rule, `user:${userId}`)
  if (!decision.allowed) throw tooManyRequests(decision.retryAfterSeconds)
}

/** Drops windows older than the retention period; called by the daily cron. */
export const pruneRateLimitBuckets = async (db: D1Database, now = new Date()): Promise<void> => {
  await db
    .prepare('DELETE FROM rate_limit_buckets WHERE window_start < ?')
    .bind(now.getTime() - RETENTION_MS)
    .run()
}
