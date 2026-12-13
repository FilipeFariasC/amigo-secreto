import type { PublicUser } from '../../shared/types'
import { newId } from '../domain/tokens'

export interface UserRow {
  id: string
  google_sub: string
  email: string
  email_verified: number
  name: string
  picture_url: string | null
  created_at: string
  updated_at: string
}

export interface ExternalIdentity {
  subject: string
  email: string
  emailVerified: boolean
  name: string
  pictureUrl: string | null
}

export const toPublicUser = (user: UserRow): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  pictureUrl: user.picture_url,
})

export const upsertUser = async (db: D1Database, identity: ExternalIdentity): Promise<UserRow> => {
  const now = new Date().toISOString()

  const row = await db
    .prepare(
      `INSERT INTO users (id, google_sub, email, email_verified, name, picture_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (google_sub) DO UPDATE SET
         email = excluded.email,
         email_verified = excluded.email_verified,
         name = excluded.name,
         picture_url = excluded.picture_url,
         updated_at = excluded.updated_at
       RETURNING *`,
    )
    .bind(
      newId(),
      identity.subject,
      identity.email,
      identity.emailVerified ? 1 : 0,
      identity.name,
      identity.pictureUrl,
      now,
      now,
    )
    .first<UserRow>()

  if (!row) throw new Error('Failed to persist user identity')
  return row
}

export const findUserById = async (db: D1Database, userId: string): Promise<UserRow | null> =>
  db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<UserRow>()
