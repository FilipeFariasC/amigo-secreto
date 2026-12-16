/**
 * Shared, algorithm-restricted JWT primitives used by the Google OIDC and
 * Cloudflare Access verifiers. Only RS256 (RSASSA-PKCS1-v1_5 + SHA-256) is
 * supported; tokens with any other algorithm must be rejected by callers.
 */

export interface JwtSegments {
  headerSegment: string
  payloadSegment: string
  signatureSegment: string
}

export interface JwtHeader {
  alg?: unknown
  kid?: unknown
  typ?: unknown
}

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/

export const splitJwt = (token: string): JwtSegments | null => {
  const segments = token.split('.')
  if (segments.length !== 3) return null
  const [headerSegment, payloadSegment, signatureSegment] = segments as [string, string, string]
  if (!headerSegment || !payloadSegment || !signatureSegment) return null
  if (
    ![headerSegment, payloadSegment, signatureSegment].every((part) => BASE64URL_PATTERN.test(part))
  ) {
    return null
  }
  return { headerSegment, payloadSegment, signatureSegment }
}

const decodeBase64UrlBytes = (segment: string): Uint8Array | null => {
  if (!BASE64URL_PATTERN.test(segment)) return null
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  try {
    const binary = atob(padded)
    return Uint8Array.from(binary, (character) => character.charCodeAt(0))
  } catch {
    return null
  }
}

export const decodeJwtJson = <T>(segment: string): T | null => {
  const bytes = decodeBase64UrlBytes(segment)
  if (!bytes) return null
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes))
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    return parsed as T
  } catch {
    return null
  }
}

export const verifyRs256Signature = async (
  segments: JwtSegments,
  jwk: JsonWebKey,
): Promise<boolean> => {
  const signature = decodeBase64UrlBytes(segments.signatureSegment)
  if (!signature) return false

  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const signedData = new TextEncoder().encode(
    `${segments.headerSegment}.${segments.payloadSegment}`,
  )
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signedData)
}
