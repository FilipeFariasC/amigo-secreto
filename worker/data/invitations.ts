import type { EmailDeliveryStatus, InvitationKind } from '../../shared/types'

export interface InvitationRow {
  id: string
  event_id: string
  token_hash: string
  kind: InvitationKind
  email: string | null
  created_by: string
  created_at: string
  expires_at: string
  consumed_at: string | null
  consumed_by: string | null
  revoked_at: string | null
  revoke_reason: string | null
  email_status: EmailDeliveryStatus
  email_idempotency_key: string | null
  email_last_attempt_at: string | null
  email_attempts: number
}

export interface NewInvitation {
  id: string
  eventId: string
  tokenHash: string
  kind: InvitationKind
  email: string | null
  createdBy: string
  now: string
  emailIdempotencyKey: string
}

/**
 * Insert is conditional on the event collecting or having a provisional draw,
 * and not cancelled, so a cancellation or confirmation racing this request can
 * never leave a usable invitation behind.
 *
 * The expiry comes from the event row inside the same statement, so a
 * concurrent reschedule can never leave an invitation with a stale deadline:
 * invitations created before the draw expire at `invitation_deadline`; post-draw
 * provisional invitations expire at `starts_at`.
 * Returns the number of inserted rows.
 */
export const insertInvitation = async (
  db: D1Database,
  invitation: NewInvitation,
): Promise<number> => {
  const result = await db
    .prepare(
      `INSERT INTO invitations
         (id, event_id, token_hash, kind, email, created_by, created_at, expires_at,
          email_status, email_idempotency_key)
       SELECT ?, ?, ?, ?, ?, ?, ?,
              CASE WHEN e.status = 'drawn' THEN e.starts_at ELSE e.invitation_deadline END,
              'not_requested', ?
       FROM events e
       WHERE e.id = ? AND e.cancelled_at IS NULL
         AND (e.status = 'collecting' OR (e.status = 'drawn' AND e.confirmed_at IS NULL))`,
    )
    .bind(
      invitation.id,
      invitation.eventId,
      invitation.tokenHash,
      invitation.kind,
      invitation.email,
      invitation.createdBy,
      invitation.now,
      invitation.emailIdempotencyKey,
      invitation.eventId,
    )
    .run()
  return result.meta?.changes ?? 0
}

export const findInvitationByTokenHash = async (
  db: D1Database,
  tokenHash: string,
): Promise<InvitationRow | null> =>
  db
    .prepare('SELECT * FROM invitations WHERE token_hash = ?')
    .bind(tokenHash)
    .first<InvitationRow>()

export const findInvitationById = async (
  db: D1Database,
  invitationId: string,
): Promise<InvitationRow | null> =>
  db.prepare('SELECT * FROM invitations WHERE id = ?').bind(invitationId).first<InvitationRow>()

export const listEventInvitations = async (
  db: D1Database,
  eventId: string,
): Promise<InvitationRow[]> => {
  const result = await db
    .prepare('SELECT * FROM invitations WHERE event_id = ? ORDER BY created_at DESC')
    .bind(eventId)
    .all<InvitationRow>()
  return result.results
}

export const countPendingInvitations = async (
  db: D1Database,
  eventId: string,
  now: string,
): Promise<number> => {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS count FROM invitations
       WHERE event_id = ? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?`,
    )
    .bind(eventId, now)
    .first<{ count: number }>()
  return row?.count ?? 0
}

export const setInvitationEmailStatus = async (
  db: D1Database,
  invitationId: string,
  status: EmailDeliveryStatus,
): Promise<void> => {
  await db
    .prepare('UPDATE invitations SET email_status = ? WHERE id = ?')
    .bind(status, invitationId)
    .run()
}

/**
 * Every FMail call is an attempt, even when the result is `FAILED`. The
 * timestamp starts the resend cooldown; the counter allocates a fresh
 * idempotency key on the next attempt.
 */
export const recordInvitationEmailAttempt = async (
  db: D1Database,
  invitationId: string,
  status: EmailDeliveryStatus,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `UPDATE invitations
          SET email_status = ?, email_last_attempt_at = ?, email_attempts = email_attempts + 1
        WHERE id = ?`,
    )
    .bind(status, now, invitationId)
    .run()
}

/** Raw tokens are never stored; a resend rotates the single-use token. */
export const rotateInvitationToken = async (
  db: D1Database,
  invitationId: string,
  tokenHash: string,
): Promise<void> => {
  await db
    .prepare('UPDATE invitations SET token_hash = ? WHERE id = ?')
    .bind(tokenHash, invitationId)
    .run()
}

export const findOpenInvitationByEvent = async (
  db: D1Database,
  eventId: string,
): Promise<InvitationRow | null> =>
  db
    .prepare(
      `SELECT * FROM invitations
        WHERE event_id = ? AND kind = 'open' AND revoked_at IS NULL
        LIMIT 1`,
    )
    .bind(eventId)
    .first<InvitationRow>()

export const revokeInvitation = async (
  db: D1Database,
  invitationId: string,
  reason: string,
  now: string,
): Promise<number> => {
  const result = await db
    .prepare(
      `UPDATE invitations SET revoked_at = ?, revoke_reason = ?
       WHERE id = ? AND consumed_at IS NULL AND revoked_at IS NULL`,
    )
    .bind(now, reason, invitationId)
    .run()
  return result.meta?.changes ?? 0
}

/**
 * Revokes every still-usable invitation of one event. Idempotent: already
 * consumed or revoked rows keep their terminal state.
 */
export const revokeActiveInvitationsForEvent = async (
  db: D1Database,
  eventId: string,
  reason: string,
  now: string,
): Promise<number> => {
  const result = await db
    .prepare(
      `UPDATE invitations SET revoked_at = ?, revoke_reason = ?
       WHERE event_id = ? AND consumed_at IS NULL AND revoked_at IS NULL`,
    )
    .bind(now, reason, eventId)
    .run()
  return result.meta?.changes ?? 0
}

/**
 * Reconciliation for cancellations whose immediate revocation failed or that
 * raced with invitation creation. Runs from the scheduled handler.
 */
export const revokeActiveInvitationsForCancelledEvents = async (
  db: D1Database,
  reason: string,
  now: string,
): Promise<number> => {
  const result = await db
    .prepare(
      `UPDATE invitations SET revoked_at = ?, revoke_reason = ?
       WHERE consumed_at IS NULL AND revoked_at IS NULL
         AND event_id IN (SELECT id FROM events WHERE cancelled_at IS NOT NULL)`,
    )
    .bind(now, reason)
    .run()
  return result.meta?.changes ?? 0
}

export const consumeInvitation = async (
  db: D1Database,
  invitationId: string,
  userId: string,
  now: string,
): Promise<number> => {
  const result = await db
    .prepare(
      `UPDATE invitations SET consumed_at = ?, consumed_by = ?
       WHERE id = ? AND consumed_at IS NULL AND revoked_at IS NULL`,
    )
    .bind(now, userId, invitationId)
    .run()
  return result.meta?.changes ?? 0
}
