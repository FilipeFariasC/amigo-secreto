import { base64UrlEncode } from '../../worker/domain/tokens'
import { TEST_ACCESS_PRIVATE_JWK } from './accessKeys'

export const TEST_TEAM_DOMAIN = 'team.cloudflareaccess.com'
export const TEST_ACCESS_AUD = 'test-access-aud'
export const TEST_ACCESS_NOW = new Date('2026-12-15T12:00:00.000Z')

const encodeJson = (value: unknown): string =>
  base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)))

export const signJwt = async (options: {
  header?: Record<string, unknown>
  claims: Record<string, unknown>
  privateJwk?: JsonWebKey
}): Promise<string> => {
  const header = { alg: 'RS256', kid: 'test-key-1', typ: 'JWT', ...options.header }
  const signingInput = `${encodeJson(header)}.${encodeJson(options.claims)}`
  const key = await crypto.subtle.importKey(
    'jwk',
    options.privateJwk ?? TEST_ACCESS_PRIVATE_JWK,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput),
  )
  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`
}

export const accessClaims = (
  overrides: Record<string, unknown> = {},
  now: Date = TEST_ACCESS_NOW,
): Record<string, unknown> => {
  const nowSeconds = Math.floor(now.getTime() / 1000)
  return {
    iss: `https://${TEST_TEAM_DOMAIN}`,
    aud: [TEST_ACCESS_AUD],
    exp: nowSeconds + 3600,
    iat: nowSeconds - 60,
    nbf: nowSeconds - 60,
    sub: 'user-123',
    email: 'person@example.com',
    ...overrides,
  }
}
