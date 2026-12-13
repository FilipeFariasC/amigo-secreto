import { upsertUser, type UserRow } from '../data/users'
import { base64UrlEncode, randomToken, sha256Hex } from '../domain/tokens'
import type { Env } from '../env'
import { badRequest, serviceUnavailable, unauthorized } from '../http/errors'
import { getGoogleDiscovery, IdTokenError, verifyGoogleIdToken } from './jwt'

interface OAuthStateRow {
  state_hash: string
  nonce: string
  code_verifier: string
  return_to: string
  expires_at: string
}

const STATE_TTL_MS = 10 * 60 * 1000

const googleConfig = (env: Env): { clientId: string; clientSecret: string } => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw serviceUnavailable(
      'google_not_configured',
      'Google sign-in is not configured for this environment.',
    )
  }
  return { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
}

export const googleRedirectUri = (env: Env): string => `${env.APP_ORIGIN}/api/auth/google/callback`

export const buildAuthorizationUrl = async (env: Env, returnTo: string): Promise<string> => {
  const { clientId } = googleConfig(env)
  const discovery = await getGoogleDiscovery()

  const state = randomToken(32)
  const nonce = randomToken(16)
  const codeVerifier = randomToken(32)
  const challengeBytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(codeVerifier),
  )
  const codeChallenge = base64UrlEncode(new Uint8Array(challengeBytes))

  const now = new Date()
  await env.DB.prepare(
    `INSERT INTO oauth_states (state_hash, nonce, code_verifier, return_to, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      await sha256Hex(state),
      nonce,
      codeVerifier,
      returnTo,
      now.toISOString(),
      new Date(now.getTime() + STATE_TTL_MS).toISOString(),
    )
    .run()

  const parameters = new URLSearchParams({
    client_id: clientId,
    redirect_uri: googleRedirectUri(env),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })

  return `${discovery.authorization_endpoint}?${parameters.toString()}`
}

export const completeGoogleLogin = async (
  env: Env,
  code: string,
  state: string,
): Promise<{ user: UserRow; returnTo: string }> => {
  const { clientId, clientSecret } = googleConfig(env)
  const stateHash = await sha256Hex(state)

  const saved = await env.DB.prepare('SELECT * FROM oauth_states WHERE state_hash = ?')
    .bind(stateHash)
    .first<OAuthStateRow>()

  if (!saved) {
    throw badRequest('invalid_state', 'This sign-in link is invalid or was already used.')
  }

  await env.DB.prepare('DELETE FROM oauth_states WHERE state_hash = ?').bind(stateHash).run()

  if (new Date(saved.expires_at).getTime() <= Date.now()) {
    throw badRequest('expired_state', 'This sign-in attempt expired. Please start again.')
  }

  const discovery = await getGoogleDiscovery()
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: googleRedirectUri(env),
    grant_type: 'authorization_code',
    code_verifier: saved.code_verifier,
  })

  const tokenResponse = await fetch(discovery.token_endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
    },
    body,
  })

  if (!tokenResponse.ok) {
    throw unauthorized('Google sign-in did not complete. Please try again.')
  }

  const tokens = (await tokenResponse.json()) as { id_token?: unknown }
  if (typeof tokens.id_token !== 'string') {
    throw unauthorized('Google did not return an identity token.')
  }

  let claims
  try {
    claims = await verifyGoogleIdToken({
      idToken: tokens.id_token,
      clientId,
      nonce: saved.nonce,
    })
  } catch (error) {
    const name = error instanceof IdTokenError ? error.name : 'unknown_error'
    console.warn(JSON.stringify({ level: 'warn', event: 'id_token_rejected', name }))
    throw unauthorized('Google sign-in could not be verified. Please try again.')
  }

  const user = await upsertUser(env.DB, {
    subject: claims.sub,
    email: claims.email,
    emailVerified: true,
    name: claims.name,
    pictureUrl: claims.picture,
  })

  return { user, returnTo: saved.return_to }
}
