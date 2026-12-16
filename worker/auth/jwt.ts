/**
 * Minimal OIDC ID-token verification for Google.
 *
 * Validates signature (RS256 via JWKS), issuer, audience, expiry, issued-at and
 * nonce. The client id is the audience; the nonce binds the token to the
 * authorization request that this Worker started.
 */

import { decodeJwtJson, splitJwt, verifyRs256Signature, type JwtHeader } from './jwt-crypto'

const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com'])
const CLOCK_SKEW_SECONDS = 60

export interface GoogleClaims {
  sub: string
  email: string
  email_verified: boolean
  name: string
  picture: string | null
  nonce: string | null
}

export interface GoogleDiscovery {
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

interface CachedValue<T> {
  value: T
  expiresAt: number
}

let discoveryCache: CachedValue<GoogleDiscovery> | null = null
let jwksCache: CachedValue<JsonWebKeySet> | null = null

interface JsonWebKeySet {
  keys: GoogleJwk[]
}

interface GoogleJwk extends JsonWebKey {
  kid?: string
}

interface JwtPayload {
  iss?: unknown
  aud?: unknown
  azp?: unknown
  exp?: unknown
  iat?: unknown
  nbf?: unknown
  nonce?: unknown
  sub?: unknown
  email?: unknown
  email_verified?: unknown
  name?: unknown
  picture?: unknown
}

export class IdTokenError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IdTokenError'
  }
}

const fetchJson = async <T>(url: string): Promise<T> => {
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new IdTokenError('Google identity service is unavailable.')
  return (await response.json()) as T
}

export const getGoogleDiscovery = async (): Promise<GoogleDiscovery> => {
  const now = Date.now()
  if (discoveryCache && discoveryCache.expiresAt > now) return discoveryCache.value

  const document = await fetchJson<GoogleDiscovery>(
    'https://accounts.google.com/.well-known/openid-configuration',
  )
  if (!document.authorization_endpoint || !document.token_endpoint || !document.jwks_uri) {
    throw new IdTokenError('Malformed Google discovery document.')
  }

  discoveryCache = { value: document, expiresAt: now + 60 * 60 * 1000 }
  return document
}

const getJwks = async (forceRefresh = false): Promise<JsonWebKeySet> => {
  const now = Date.now()
  if (!forceRefresh && jwksCache && jwksCache.expiresAt > now) return jwksCache.value

  const discovery = await getGoogleDiscovery()
  const jwks = await fetchJson<JsonWebKeySet>(discovery.jwks_uri)
  jwksCache = { value: jwks, expiresAt: now + 60 * 60 * 1000 }
  return jwks
}

const findSigningKey = async (kid: string | undefined): Promise<JsonWebKey | null> => {
  const jwks = await getJwks()
  const cached = jwks.keys.find((candidate) => candidate.kid === kid)
  if (cached) return cached

  const refreshed = await getJwks(true)
  return refreshed.keys.find((candidate) => candidate.kid === kid) ?? null
}

export const verifyGoogleIdToken = async (options: {
  idToken: string
  clientId: string
  nonce: string
  now?: Date
}): Promise<GoogleClaims> => {
  const { idToken, clientId, nonce } = options
  const now = options.now ?? new Date()
  const nowSeconds = Math.floor(now.getTime() / 1000)

  const segments = splitJwt(idToken)
  if (!segments) throw new IdTokenError('Malformed ID token.')

  const header = decodeJwtJson<JwtHeader>(segments.headerSegment)
  if (!header) throw new IdTokenError('Malformed ID token.')
  if (header.alg !== 'RS256') throw new IdTokenError('Unexpected ID token algorithm.')

  const jwk = await findSigningKey(typeof header.kid === 'string' ? header.kid : undefined)
  if (!jwk) throw new IdTokenError('ID token signing key not found.')

  const valid = await verifyRs256Signature(segments, jwk).catch(() => false)
  if (!valid) throw new IdTokenError('ID token signature is invalid.')

  const payload = decodeJwtJson<JwtPayload>(segments.payloadSegment)
  if (!payload) throw new IdTokenError('Malformed ID token.')

  if (typeof payload.iss !== 'string' || !GOOGLE_ISSUERS.has(payload.iss)) {
    throw new IdTokenError('Unexpected ID token issuer.')
  }

  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!audience.includes(clientId)) throw new IdTokenError('ID token audience mismatch.')
  if (payload.azp !== undefined && payload.azp !== clientId) {
    throw new IdTokenError('ID token authorized party mismatch.')
  }

  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds - CLOCK_SKEW_SECONDS) {
    throw new IdTokenError('ID token has expired.')
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSeconds + CLOCK_SKEW_SECONDS) {
    throw new IdTokenError('ID token was issued in the future.')
  }
  if (typeof payload.nbf === 'number' && payload.nbf > nowSeconds + CLOCK_SKEW_SECONDS) {
    throw new IdTokenError('ID token is not valid yet.')
  }
  if (typeof payload.nonce !== 'string' || payload.nonce !== nonce) {
    throw new IdTokenError('ID token nonce mismatch.')
  }

  if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
    throw new IdTokenError('ID token is missing a subject.')
  }
  if (typeof payload.email !== 'string' || payload.email.length === 0) {
    throw new IdTokenError('Google account did not share an email address.')
  }
  if (payload.email_verified !== true) {
    throw new IdTokenError('Google account email is not verified.')
  }

  return {
    sub: payload.sub,
    email: payload.email,
    email_verified: true,
    name: typeof payload.name === 'string' && payload.name.trim() ? payload.name : payload.email,
    picture: typeof payload.picture === 'string' ? payload.picture : null,
    nonce: typeof payload.nonce === 'string' ? payload.nonce : null,
  }
}
