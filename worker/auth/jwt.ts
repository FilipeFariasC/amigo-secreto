/**
 * Minimal OIDC ID-token verification for Google.
 *
 * Validates signature (RS256 via JWKS), issuer, audience, expiry, issued-at and
 * nonce. The client id is the audience; the nonce binds the token to the
 * authorization request that this Worker started.
 */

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

interface JwtHeader {
  alg: string
  kid?: string
  typ?: string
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

const decodeBase64UrlJson = <T>(segment: string): T => {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  return JSON.parse(new TextDecoder().decode(bytes)) as T
}

const decodeBase64UrlBytes = (segment: string): Uint8Array => {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

const importRsaKey = async (jwk: JsonWebKey): Promise<CryptoKey> =>
  crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
    'verify',
  ])

const verifySignature = async (token: string, jwks: JsonWebKeySet): Promise<void> => {
  const segments = token.split('.')
  if (segments.length !== 3) throw new IdTokenError('Malformed ID token.')
  const [headerSegment, payloadSegment, signatureSegment] = segments as [string, string, string]

  const header = decodeBase64UrlJson<JwtHeader>(headerSegment)
  if (header.alg !== 'RS256') throw new IdTokenError('Unexpected ID token algorithm.')

  let jwk = jwks.keys.find((candidate) => candidate.kid === header.kid)
  if (!jwk) {
    jwk = (await getJwks(true)).keys.find((candidate) => candidate.kid === header.kid)
  }
  if (!jwk) throw new IdTokenError('ID token signing key not found.')

  const key = await importRsaKey(jwk)
  const signedData = new TextEncoder().encode(`${headerSegment}.${payloadSegment}`)
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    decodeBase64UrlBytes(signatureSegment),
    signedData,
  )
  if (!valid) throw new IdTokenError('ID token signature is invalid.')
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

  const jwks = await getJwks()
  await verifySignature(idToken, jwks)

  const payload = decodeBase64UrlJson<JwtPayload>(idToken.split('.')[1] as string)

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
