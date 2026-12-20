import type { LoginProviderId } from '../domain/identity'
import { constantTimeEqual, randomToken, sha256Hex } from '../domain/tokens'
import { badRequest } from '../http/errors'

interface OAuthStateRow {
  provider: string
  nonce: string
  code_verifier: string
  return_to: string
  browser_hash: string | null
  expires_at: string
}

export interface NewOAuthState {
  provider: LoginProviderId
  nonce: string
  codeVerifier: string
  returnTo: string
}

export interface CreatedOAuthState {
  /** Opaque value carried in the `state` query parameter. */
  state: string
  /** Opaque value for the browser-bound cookie; only its hash is stored. */
  browserBinding: string
}

export interface ConsumedOAuthState {
  nonce: string
  codeVerifier: string
  returnTo: string
}

export interface ConsumeOAuthState {
  provider: LoginProviderId
  state: string
  browserBinding: string
  now?: Date
}

/** Kept in sync with the binding cookie's Max-Age. */
export const OAUTH_STATE_TTL_SECONDS = 10 * 60
const STATE_TTL_MS = OAUTH_STATE_TTL_SECONDS * 1000

/**
 * Persists only the state hash and the browser-binding hash. The raw values
 * exist only in the authorization URL and the HttpOnly cookie.
 */
export const createOAuthState = async (
  db: D1Database,
  input: NewOAuthState,
): Promise<CreatedOAuthState> => {
  const state = randomToken(32)
  const browserBinding = randomToken(32)
  const now = new Date()

  await db
    .prepare(
      `INSERT INTO oauth_states
         (state_hash, provider, nonce, code_verifier, return_to, browser_hash, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      await sha256Hex(state),
      input.provider,
      input.nonce,
      input.codeVerifier,
      input.returnTo,
      await sha256Hex(browserBinding),
      now.toISOString(),
      new Date(now.getTime() + STATE_TTL_MS).toISOString(),
    )
    .run()

  return { state, browserBinding }
}

const invalidState = () =>
  badRequest('invalid_state', 'This sign-in link is invalid or was already used.')

/**
 * Consumes the state exactly once. The browser binding must match before the
 * row is deleted, so a forged callback cannot burn the legitimate browser's
 * state. Provider mismatches still consume the row.
 */
export const consumeOAuthState = async (
  db: D1Database,
  input: ConsumeOAuthState,
): Promise<ConsumedOAuthState> => {
  const stateHash = await sha256Hex(input.state)
  const saved = await db
    .prepare('SELECT * FROM oauth_states WHERE state_hash = ?')
    .bind(stateHash)
    .first<OAuthStateRow>()

  if (!saved) throw invalidState()

  const presentedHash = await sha256Hex(input.browserBinding)
  if (!saved.browser_hash || !constantTimeEqual(saved.browser_hash, presentedHash)) {
    throw invalidState()
  }

  await db.prepare('DELETE FROM oauth_states WHERE state_hash = ?').bind(stateHash).run()

  if (saved.provider !== input.provider) {
    throw invalidState()
  }

  const now = input.now ?? new Date()
  if (new Date(saved.expires_at).getTime() <= now.getTime()) {
    throw badRequest('expired_state', 'This sign-in attempt expired. Please start again.')
  }

  return {
    nonce: saved.nonce,
    codeVerifier: saved.code_verifier,
    returnTo: saved.return_to,
  }
}
