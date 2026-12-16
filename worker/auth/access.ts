/**
 * Cloudflare Access JWT verification (staging only).
 *
 * Access sits in front of the staging hostname, but the Worker verifies the
 * `Cf-Access-Jwt-Assertion` header itself so a misconfigured or bypassed edge
 * policy still fails closed. Production leaves `ACCESS_REQUIRED` unset/false.
 */

import type { Env } from '../env'
import {
  decodeJwtJson,
  splitJwt,
  verifyRs256Signature,
  type JwtHeader,
  type JwtSegments,
} from './jwt-crypto'

export const ACCESS_HEADER = 'Cf-Access-Jwt-Assertion'
export const ACCESS_PLACEHOLDER_PREFIX = 'REPLACE_WITH_'

const CLOCK_SKEW_SECONDS = 60
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000
const DEFAULT_REFRESH_COOLDOWN_MS = 60 * 1000
// Hostname only (no scheme/path): e.g. "team.cloudflareaccess.com".
const TEAM_DOMAIN_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i

export class AccessJwtError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'AccessJwtError'
    this.code = code
  }
}

export interface AccessIdentity {
  subject: string | null
  email: string | null
}

export interface AccessJwk extends JsonWebKey {
  kid: string
}

export interface AccessKeySource {
  getKeys(forceRefresh?: boolean): Promise<AccessJwk[]>
}

export interface AccessKeySourceOptions {
  jwksUrl: string
  fetchKeys?: (url: string) => Promise<Response>
  now?: () => number
  cacheTtlMs?: number
  refreshCooldownMs?: number
}

interface AccessConfig {
  teamDomain: string
  audience: string
}

export type AccessConfigResult = { ok: true; config: AccessConfig } | { ok: false; reason: string }

export interface AccessCheckOptions {
  keys?: AccessKeySource
  now?: Date
}

export type AccessCheckResult =
  { allowed: true; identity: AccessIdentity | null } | { allowed: false; reason: string }

interface AccessTokenPayload {
  iss?: unknown
  aud?: unknown
  exp?: unknown
  iat?: unknown
  nbf?: unknown
  sub?: unknown
  email?: unknown
}

const isUsableJwk = (value: unknown): value is AccessJwk =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { kid?: unknown }).kid === 'string' &&
  (value as { kty?: unknown }).kty === 'RSA'

const parseKeySet = async (response: Response): Promise<AccessJwk[]> => {
  if (!response.ok) {
    throw new AccessJwtError('jwks_unavailable', 'Access key service returned an error.')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new AccessJwtError('invalid_jwks', 'Access key service returned malformed JSON.')
  }

  const rawKeys = (body as { keys?: unknown } | null)?.keys
  if (!Array.isArray(rawKeys)) {
    throw new AccessJwtError('invalid_jwks', 'Access key set is malformed.')
  }

  const keys = rawKeys.filter(isUsableJwk)
  if (keys.length === 0) {
    throw new AccessJwtError('invalid_jwks', 'Access key set has no usable keys.')
  }
  return keys
}

const defaultFetchKeys = (url: string): Promise<Response> =>
  fetch(url, { headers: { accept: 'application/json' } })

/**
 * Caches the Access JWKS per source and rate-limits forced refreshes triggered
 * by unknown key ids so a stream of forged tokens cannot hammer Cloudflare.
 */
export const createAccessKeySource = (options: AccessKeySourceOptions): AccessKeySource => {
  const fetchKeys = options.fetchKeys ?? defaultFetchKeys
  const now = options.now ?? (() => Date.now())
  const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS
  const refreshCooldownMs = options.refreshCooldownMs ?? DEFAULT_REFRESH_COOLDOWN_MS

  let cachedKeys: AccessJwk[] | null = null
  let expiresAt = 0
  let lastFetchAt = -Infinity
  let inFlight: Promise<AccessJwk[]> | null = null

  const refresh = (): Promise<AccessJwk[]> => {
    if (inFlight) return inFlight

    lastFetchAt = now()
    const pending = fetchKeys(options.jwksUrl)
      .then((response) => parseKeySet(response))
      .then((keys) => {
        cachedKeys = keys
        expiresAt = now() + cacheTtlMs
        return keys
      })

    inFlight = pending
    const clearInFlight = (): void => {
      if (inFlight === pending) inFlight = null
    }
    pending.then(clearInFlight, clearInFlight)
    return pending
  }

  return {
    getKeys(forceRefresh = false): Promise<AccessJwk[]> {
      const timestamp = now()
      if (cachedKeys && timestamp < expiresAt) {
        const withinCooldown = timestamp - lastFetchAt < refreshCooldownMs
        if (!forceRefresh || withinCooldown) return Promise.resolve(cachedKeys)
      }
      return refresh()
    },
  }
}

const defaultSources = new Map<string, AccessKeySource>()

const defaultAccessKeySource = (teamDomain: string): AccessKeySource => {
  const jwksUrl = `https://${teamDomain}/cdn-cgi/access/certs`
  const existing = defaultSources.get(jwksUrl)
  if (existing) return existing

  const source = createAccessKeySource({ jwksUrl })
  defaultSources.set(jwksUrl, source)
  return source
}

const findSigningKey = async (keys: AccessKeySource, kid: string): Promise<AccessJwk | null> => {
  const cached = await keys.getKeys(false)
  const match = cached.find((candidate) => candidate.kid === kid)
  if (match) return match

  const refreshed = await keys.getKeys(true)
  return refreshed.find((candidate) => candidate.kid === kid) ?? null
}

const matchesAudience = (value: unknown, expected: string): boolean => {
  if (typeof value === 'string') return value === expected
  if (!Array.isArray(value)) return false
  if (!value.every((entry) => typeof entry === 'string')) return false
  return value.includes(expected)
}

interface ParsedAccessToken {
  segments: JwtSegments
  kid: string
  payload: AccessTokenPayload
}

const parseAccessToken = (token: string): ParsedAccessToken => {
  const segments = splitJwt(token)
  if (!segments) throw new AccessJwtError('malformed_token', 'Malformed Access token.')

  const header = decodeJwtJson<JwtHeader>(segments.headerSegment)
  if (!header) throw new AccessJwtError('malformed_token', 'Malformed Access token.')
  if (header.alg !== 'RS256') {
    throw new AccessJwtError('unsupported_algorithm', 'Unexpected Access token algorithm.')
  }
  if (typeof header.kid !== 'string' || header.kid.length === 0) {
    throw new AccessJwtError('malformed_token', 'Access token is missing a key id.')
  }

  const payload = decodeJwtJson<AccessTokenPayload>(segments.payloadSegment)
  if (!payload) throw new AccessJwtError('malformed_token', 'Malformed Access token.')

  return { segments, kid: header.kid, payload }
}

const assertClaims = (
  payload: AccessTokenPayload,
  expected: { teamDomain: string; audience: string; nowSeconds: number },
): void => {
  if (payload.iss !== `https://${expected.teamDomain}`) {
    throw new AccessJwtError('invalid_issuer', 'Unexpected Access token issuer.')
  }
  if (!matchesAudience(payload.aud, expected.audience)) {
    throw new AccessJwtError('invalid_audience', 'Access token audience mismatch.')
  }
  if (typeof payload.exp !== 'number' || payload.exp <= expected.nowSeconds - CLOCK_SKEW_SECONDS) {
    throw new AccessJwtError('token_expired', 'Access token has expired.')
  }
  if (typeof payload.iat !== 'number' || payload.iat > expected.nowSeconds + CLOCK_SKEW_SECONDS) {
    throw new AccessJwtError('token_issued_in_future', 'Access token was issued in the future.')
  }
  if (payload.nbf !== undefined) {
    if (typeof payload.nbf !== 'number') {
      throw new AccessJwtError('invalid_not_before', 'Access token not-before claim is malformed.')
    }
    if (payload.nbf > expected.nowSeconds + CLOCK_SKEW_SECONDS) {
      throw new AccessJwtError('token_not_yet_valid', 'Access token is not valid yet.')
    }
  }
}

const identityFrom = (payload: AccessTokenPayload): AccessIdentity => ({
  subject: typeof payload.sub === 'string' && payload.sub.length > 0 ? payload.sub : null,
  email: typeof payload.email === 'string' && payload.email.length > 0 ? payload.email : null,
})

export const verifyAccessJwt = async (options: {
  token: string
  teamDomain: string
  audience: string
  keys: AccessKeySource
  now?: Date
}): Promise<AccessIdentity> => {
  const { token, teamDomain, audience, keys } = options
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000)
  const { segments, kid, payload } = parseAccessToken(token)

  const jwk = await findSigningKey(keys, kid)
  if (!jwk) throw new AccessJwtError('key_not_found', 'Access token signing key not found.')

  const valid = await verifyRs256Signature(segments, jwk).catch(() => false)
  if (!valid) throw new AccessJwtError('invalid_signature', 'Access token signature is invalid.')

  assertClaims(payload, { teamDomain, audience, nowSeconds })
  return identityFrom(payload)
}

export const resolveAccessConfig = (env: Env): AccessConfigResult => {
  const teamDomain = (env.ACCESS_TEAM_DOMAIN ?? '').trim()
  const audience = (env.ACCESS_AUD ?? '').trim()

  if (!teamDomain || !TEAM_DOMAIN_PATTERN.test(teamDomain)) {
    return { ok: false, reason: 'access_config_team_domain_invalid' }
  }
  if (!audience || audience.startsWith(ACCESS_PLACEHOLDER_PREFIX)) {
    return { ok: false, reason: 'access_config_aud_missing' }
  }

  return { ok: true, config: { teamDomain, audience } }
}

/**
 * Returns `{ allowed: true }` when Access enforcement is disabled. When
 * enabled, any missing configuration, missing header, or invalid token fails
 * closed with a stable reason code (safe to log, never contains the token).
 */
export const checkAccess = async (
  request: Request,
  env: Env,
  options: AccessCheckOptions = {},
): Promise<AccessCheckResult> => {
  if (env.ACCESS_REQUIRED !== 'true') return { allowed: true, identity: null }

  const configResult = resolveAccessConfig(env)
  if (!configResult.ok) return { allowed: false, reason: configResult.reason }

  const token = request.headers.get(ACCESS_HEADER)
  if (!token) return { allowed: false, reason: 'access_jwt_missing' }

  try {
    const identity = await verifyAccessJwt({
      token,
      teamDomain: configResult.config.teamDomain,
      audience: configResult.config.audience,
      keys: options.keys ?? defaultAccessKeySource(configResult.config.teamDomain),
      ...(options.now ? { now: options.now } : {}),
    })
    return { allowed: true, identity }
  } catch (error) {
    const reason = error instanceof AccessJwtError ? error.code : 'access_verification_failed'
    return { allowed: false, reason }
  }
}
