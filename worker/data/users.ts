import type { PublicUser } from '../../shared/types'
import type { VerifiedIdentity } from '../domain/identity'
import { newId } from '../domain/tokens'

export interface UserRow {
  id: string
  /** Legacy dual-write column kept for rollback compatibility; do not rely on it for lookup. */
  google_sub: string
  email: string
  email_verified: number
  name: string
  picture_url: string | null
  created_at: string
  updated_at: string
}

/**
 * Maps a provider-neutral identity to the legacy `users.google_sub` column
 * written during the expand/contract rollout. Google subjects are stored as
 * issued; other providers keep their prefix (`dev:<email>`, matching existing
 * development rows; future providers would use `<provider>:<subject>`).
 */
const legacySubjectFor = (identity: VerifiedIdentity): string =>
  identity.provider === 'google' ? identity.subject : `${identity.provider}:${identity.subject}`

export const toPublicUser = (user: UserRow): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  pictureUrl: user.picture_url,
})

const findUserByIdentity = (db: D1Database, identity: VerifiedIdentity): Promise<UserRow | null> =>
  db
    .prepare(
      `SELECT u.*
       FROM auth_identities a
       JOIN users u ON u.id = a.user_id
       WHERE a.provider = ? AND a.provider_subject = ?`,
    )
    .bind(identity.provider, identity.subject)
    .first<UserRow>()

const findUserByLegacySubject = (db: D1Database, legacySubject: string): Promise<UserRow | null> =>
  db.prepare('SELECT * FROM users WHERE google_sub = ?').bind(legacySubject).first<UserRow>()

const updateUserProfile = async (
  db: D1Database,
  userId: string,
  identity: VerifiedIdentity,
  now: string,
): Promise<UserRow> => {
  const row = await db
    .prepare(
      `UPDATE users
       SET email = ?, email_verified = ?, name = ?, picture_url = ?, updated_at = ?
       WHERE id = ?
       RETURNING *`,
    )
    .bind(
      identity.email,
      identity.emailVerified ? 1 : 0,
      identity.name,
      identity.pictureUrl,
      now,
      userId,
    )
    .first<UserRow>()

  if (!row) throw new Error('Failed to update user profile')
  return row
}

const linkIdentity = async (
  db: D1Database,
  identity: VerifiedIdentity,
  userId: string,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `INSERT INTO auth_identities (provider, provider_subject, user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (provider, provider_subject) DO NOTHING`,
    )
    .bind(identity.provider, identity.subject, userId, now, now)
    .run()
}

const createUserWithIdentity = async (
  db: D1Database,
  identity: VerifiedIdentity,
  now: string,
): Promise<UserRow> => {
  const userId = newId()
  const legacySubject = legacySubjectFor(identity)

  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO users (id, google_sub, email, email_verified, name, picture_url, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          userId,
          legacySubject,
          identity.email,
          identity.emailVerified ? 1 : 0,
          identity.name,
          identity.pictureUrl,
          now,
          now,
        ),
      db
        .prepare(
          `INSERT INTO auth_identities (provider, provider_subject, user_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(identity.provider, identity.subject, userId, now, now),
    ])
  } catch (error) {
    return recoverFromIdentityRace(db, identity, legacySubject, now, error)
  }

  const row = await findUserById(db, userId)
  if (!row) throw new Error('Failed to persist user identity')
  return row
}

/**
 * Concurrent first logins or an older Worker inserting the legacy row can make
 * the batch fail. Re-resolve the existing identity/user instead of failing.
 */
const recoverFromIdentityRace = async (
  db: D1Database,
  identity: VerifiedIdentity,
  legacySubject: string,
  now: string,
  originalError: unknown,
): Promise<UserRow> => {
  const existing = await findUserByIdentity(db, identity)
  if (existing) return updateUserProfile(db, existing.id, identity, now)

  const legacy = await findUserByLegacySubject(db, legacySubject)
  if (!legacy) throw originalError

  await linkIdentity(db, identity, legacy.id, now)
  return updateUserProfile(db, legacy.id, identity, now)
}

export const upsertUser = async (db: D1Database, identity: VerifiedIdentity): Promise<UserRow> => {
  const now = new Date().toISOString()

  const existing = await findUserByIdentity(db, identity)
  if (existing) return updateUserProfile(db, existing.id, identity, now)

  const legacy = await findUserByLegacySubject(db, legacySubjectFor(identity))
  if (legacy) {
    await linkIdentity(db, identity, legacy.id, now)
    const linked = await findUserByIdentity(db, identity)
    if (!linked) throw new Error('Failed to link user identity')
    return updateUserProfile(db, linked.id, identity, now)
  }

  return createUserWithIdentity(db, identity, now)
}

export const findUserById = async (db: D1Database, userId: string): Promise<UserRow | null> =>
  db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<UserRow>()
