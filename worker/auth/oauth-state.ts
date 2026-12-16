import type { LoginProviderId } from '../domain/identity'
import { randomToken, sha256Hex } from '../domain/tokens'
import { badRequest } from '../http/errors'

interface OAuthStateRow {
  provider: string
  nonce: string
  code_verifier: string
  return_to: string
  expires_at: string
}

export interface NewOAuthState {
  provider: LoginProviderId
  nonce: string
  codeVerifier: string
  returnTo: string
}

export interface ConsumedOAuthState {
  nonce: string
  codeVerifier: string
  returnTo: string
}

const STATE_TTL_MS = 10 * 60 * 1000

/** Persists only the state hash and binds the flow to its provider. */
export const createOAuthState = async (db: D1Database, input: NewOAuthState): Promise<string> => {
  const state = randomToken(32)
  const now = new Date()

  await db
    .prepare(
      `INSERT INTO oauth_states (state_hash, provider, nonce, code_verifier, return_to, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      await sha256Hex(state),
      input.provider,
      input.nonce,
      input.codeVerifier,
      input.returnTo,
      now.toISOString(),
      new Date(now.getTime() + STATE_TTL_MS).toISOString(),
    )
    .run()

  return state
}

/** Consumes the state exactly once and rejects provider mismatches. */
export const consumeOAuthState = async (
  db: D1Database,
  input: { provider: LoginProviderId; state: string; now?: Date },
): Promise<ConsumedOAuthState> => {
  const stateHash = await sha256Hex(input.state)
  const saved = await db
    .prepare('SELECT * FROM oauth_states WHERE state_hash = ?')
    .bind(stateHash)
    .first<OAuthStateRow>()

  if (!saved) {
    throw badRequest('invalid_state', 'This sign-in link is invalid or was already used.')
  }

  await db.prepare('DELETE FROM oauth_states WHERE state_hash = ?').bind(stateHash).run()

  if (saved.provider !== input.provider) {
    throw badRequest('invalid_state', 'This sign-in link is invalid or was already used.')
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
