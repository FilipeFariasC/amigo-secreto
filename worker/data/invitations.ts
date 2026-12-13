import type { EmailDeliveryStatus } from '../../shared/types'

export interface InvitationRow {
  id: string
  event_id: string
  token_hash: string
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
}

export interface NewInvitation {
  id: string
  eventId: string
  tokenHash: string
  email: string | null
  createdBy: string
  expiresAt: string
  now: string
  emailIdempotencyKey: string
}

export const insertInvitation = async (
  db: D1Database,
  invitation: NewInvitation,
): Promise<void> => {
  await db
    .prepare(
      `INSERT INTO invitations
         (id, event_id, token_hash, email, created_by, created_at, expires_at,
          email_status, email_idempotency_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'not_requested', ?)`,
    )
    .bind(
      invitation.id,
      invitation.eventId,
      invitation.tokenHash,
      invitation.email,
      invitation.createdBy,
      invitation.now,
      invitation.expiresAt,
      invitation.emailIdempotencyKey,
    )
    .run()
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
