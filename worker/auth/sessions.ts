import { findUserById, type UserRow } from '../data/users'
import { randomToken, sha256Hex } from '../domain/tokens'
import type { Env } from '../env'
import { parseCookies, SESSION_COOKIE } from '../http/cookies'

export interface CreatedSession {
  token: string
  expiresAt: string
  maxAgeSeconds: number
}

const MAX_SESSION_SECONDS = 90 * 24 * 60 * 60
const MIN_SESSION_HOURS = 1
const DEFAULT_SESSION_DAYS = 30

const sessionTtlDays = (env: Env): number => {
  const configured = Number(env.SESSION_TTL_DAYS ?? String(DEFAULT_SESSION_DAYS))
  if (!Number.isFinite(configured)) return DEFAULT_SESSION_DAYS
  return Math.min(90, Math.max(1, Math.floor(configured)))
}

/**
 * `SESSION_TTL_HOURS` wins over `SESSION_TTL_DAYS` when it is a positive
 * number, allowing staging to match Cloudflare Access's 6-hour session.
 */
export const sessionMaxAgeSeconds = (env: Env): number => {
  if (env.SESSION_TTL_HOURS !== undefined && env.SESSION_TTL_HOURS.trim() !== '') {
    const hours = Number(env.SESSION_TTL_HOURS)
    if (Number.isFinite(hours) && hours > 0) {
      const seconds = Math.floor(hours * 60 * 60)
      return Math.min(MAX_SESSION_SECONDS, Math.max(MIN_SESSION_HOURS * 60 * 60, seconds))
    }
  }
  return sessionTtlDays(env) * 24 * 60 * 60
}

export const createSession = async (env: Env, userId: string): Promise<CreatedSession> => {
  const token = randomToken(32)
  const tokenHash = await sha256Hex(token)
  const now = new Date()
  const maxAgeSeconds = sessionMaxAgeSeconds(env)
  const expiresAt = new Date(now.getTime() + maxAgeSeconds * 1000).toISOString()

  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  )
    .bind(tokenHash, userId, now.toISOString(), expiresAt)
    .run()

  return { token, expiresAt, maxAgeSeconds }
}

export const sessionTokenFromRequest = (request: Request): string | null =>
  parseCookies(request).get(SESSION_COOKIE) ?? null

export const resolveSessionUser = async (env: Env, request: Request): Promise<UserRow | null> => {
  const token = sessionTokenFromRequest(request)
  if (!token) return null

  const tokenHash = await sha256Hex(token)
  const row = await env.DB.prepare(
    `SELECT s.expires_at AS session_expires_at, s.revoked_at AS session_revoked_at, u.*
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<UserRow & { session_expires_at: string; session_revoked_at: string | null }>()

  if (!row) return null

  const expired = new Date(row.session_expires_at).getTime() <= Date.now()
  if (row.session_revoked_at || expired) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run()
    return null
  }

  return findUserById(env.DB, row.id)
}

export const revokeSessionByToken = async (env: Env, token: string | null): Promise<void> => {
  if (!token) return
  const tokenHash = await sha256Hex(token)
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run()
}

export const pruneExpiredAuthState = async (env: Env, now: Date): Promise<void> => {
  const iso = now.toISOString()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(iso),
    env.DB.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').bind(iso),
  ])
}
