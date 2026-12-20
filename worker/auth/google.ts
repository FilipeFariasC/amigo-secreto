import type { VerifiedIdentity } from '../domain/identity'
import { base64UrlEncode, randomToken } from '../domain/tokens'
import type { Env } from '../env'
import { serviceUnavailable, unauthorized } from '../http/errors'
import { getGoogleDiscovery, IdTokenError, verifyGoogleIdToken } from './jwt'
import type { OAuthAuthorization, OAuthCallbackResult, OAuthProvider } from './oauth'
import { consumeOAuthState, createOAuthState } from './oauth-state'

const GOOGLE_PROVIDER_ID = 'google' as const

const googleConfig = (env: Env): { clientId: string; clientSecret: string } => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw serviceUnavailable(
      'google_not_configured',
      'Google sign-in is not configured for this environment.',
    )
  }
  return { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
}

const isGoogleLoginConfigured = (env: Env): boolean =>
  Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)

const googleRedirectUri = (env: Env): string => `${env.APP_ORIGIN}/api/auth/google/callback`

const buildAuthorizationUrl = async (env: Env, returnTo: string): Promise<OAuthAuthorization> => {
  const { clientId } = googleConfig(env)
  const discovery = await getGoogleDiscovery()

  const nonce = randomToken(16)
  const codeVerifier = randomToken(32)
  const challengeBytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(codeVerifier),
  )
  const codeChallenge = base64UrlEncode(new Uint8Array(challengeBytes))
  const { state, browserBinding } = await createOAuthState(env.DB, {
    provider: GOOGLE_PROVIDER_ID,
    nonce,
    codeVerifier,
    returnTo,
  })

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

  return {
    authorizationUrl: `${discovery.authorization_endpoint}?${parameters.toString()}`,
    browserBinding,
  }
}

const completeCallback = async (
  env: Env,
  code: string,
  state: string,
  browserBinding: string,
): Promise<OAuthCallbackResult> => {
  const { clientId, clientSecret } = googleConfig(env)
  const saved = await consumeOAuthState(env.DB, {
    provider: GOOGLE_PROVIDER_ID,
    state,
    browserBinding,
  })

  const discovery = await getGoogleDiscovery()
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: googleRedirectUri(env),
    grant_type: 'authorization_code',
    code_verifier: saved.codeVerifier,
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

  const identity: VerifiedIdentity = {
    provider: GOOGLE_PROVIDER_ID,
    subject: claims.sub,
    email: claims.email,
    emailVerified: true,
    name: claims.name,
    pictureUrl: claims.picture,
  }

  return { identity, returnTo: saved.returnTo }
}

export const googleOAuthProvider: OAuthProvider = {
  id: GOOGLE_PROVIDER_ID,
  isConfigured: isGoogleLoginConfigured,
  buildAuthorizationUrl,
  completeCallback,
}
