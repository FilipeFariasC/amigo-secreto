import { describe, expect, it } from 'vitest'

import {
  ACCESS_HEADER,
  AccessJwtError,
  checkAccess,
  createAccessKeySource,
  resolveAccessConfig,
  verifyAccessJwt,
  type AccessJwk,
  type AccessKeySource,
} from '../../worker/auth/access'
import type { Env } from '../../worker/env'
import { TEST_ACCESS_PUBLIC_JWK } from '../fixtures/accessKeys'
import {
  TEST_ACCESS_AUD,
  TEST_ACCESS_NOW,
  TEST_TEAM_DOMAIN,
  accessClaims,
  signJwt,
} from '../fixtures/jwt'

const staticKeys = (
  keys: AccessJwk[] = [TEST_ACCESS_PUBLIC_JWK],
  calls?: boolean[],
): AccessKeySource => ({
  getKeys: async (forceRefresh = false) => {
    calls?.push(forceRefresh)
    return keys
  },
})

const verify = (
  token: string,
  overrides: Partial<Parameters<typeof verifyAccessJwt>[0]> = {},
): Promise<{ subject: string | null; email: string | null }> =>
  verifyAccessJwt({
    token,
    teamDomain: TEST_TEAM_DOMAIN,
    audience: TEST_ACCESS_AUD,
    keys: staticKeys(),
    now: TEST_ACCESS_NOW,
    ...overrides,
  })

const rejectionCode = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise
    expect.unreachable('expected rejection')
  } catch (error) {
    expect(error).toBeInstanceOf(AccessJwtError)
    return (error as AccessJwtError).code
  }
}

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

describe('verifyAccessJwt', () => {
  it('accepts a valid RS256 token and returns identity claims', async () => {
    const token = await signJwt({ claims: accessClaims() })
    await expect(verify(token)).resolves.toEqual({
      subject: 'user-123',
      email: 'person@example.com',
    })
  })

  it('accepts a single-string audience and an audience array', async () => {
    const single = await signJwt({ claims: accessClaims({ aud: TEST_ACCESS_AUD }) })
    const array = await signJwt({
      claims: accessClaims({ aud: ['other-aud', TEST_ACCESS_AUD] }),
    })

    await expect(verify(single)).resolves.toBeTruthy()
    await expect(verify(array)).resolves.toBeTruthy()
  })

  it('rejects malformed tokens', async () => {
    expect(await rejectionCode(verify('not-a-jwt'))).toBe('malformed_token')
    expect(await rejectionCode(verify('a.b.c'))).toBe('malformed_token')

    const valid = await signJwt({ claims: accessClaims() })
    const [, payload, signature] = valid.split('.') as [string, string, string]
    expect(await rejectionCode(verify(`bm90LWpzb24.${payload}.${signature}`))).toBe(
      'malformed_token',
    )
  })

  it('rejects non-RS256 algorithms', async () => {
    const token = await signJwt({
      header: { alg: 'HS256' },
      claims: accessClaims(),
    })
    expect(await rejectionCode(verify(token))).toBe('unsupported_algorithm')
  })

  it('rejects a tampered signature', async () => {
    const token = await signJwt({ claims: accessClaims() })
    const [, payload, signature] = token.split('.') as [string, string, string]
    const tampered = `${token.split('.')[0]}.${payload}.${signature.slice(0, -4)}AAAA`
    expect(await rejectionCode(verify(tampered))).toBe('invalid_signature')
  })

  it('rejects wrong issuer', async () => {
    const token = await signJwt({
      claims: accessClaims({ iss: 'https://evil.cloudflareaccess.com' }),
    })
    expect(await rejectionCode(verify(token))).toBe('invalid_issuer')
  })

  it('rejects wrong audience', async () => {
    const token = await signJwt({ claims: accessClaims({ aud: ['other-aud'] }) })
    expect(await rejectionCode(verify(token))).toBe('invalid_audience')
  })

  it('enforces exp, iat and nbf with clock skew', async () => {
    const nowSeconds = Math.floor(TEST_ACCESS_NOW.getTime() / 1000)

    const expired = await signJwt({ claims: accessClaims({ exp: nowSeconds - 120 }) })
    expect(await rejectionCode(verify(expired))).toBe('token_expired')

    const withinSkew = await signJwt({ claims: accessClaims({ exp: nowSeconds - 30 }) })
    await expect(verify(withinSkew)).resolves.toBeTruthy()

    const futureIat = await signJwt({ claims: accessClaims({ iat: nowSeconds + 120 }) })
    expect(await rejectionCode(verify(futureIat))).toBe('token_issued_in_future')

    const futureNbf = await signJwt({ claims: accessClaims({ nbf: nowSeconds + 120 }) })
    expect(await rejectionCode(verify(futureNbf))).toBe('token_not_yet_valid')

    const malformedNbf = await signJwt({ claims: accessClaims({ nbf: 'soon' }) })
    expect(await rejectionCode(verify(malformedNbf))).toBe('invalid_not_before')
  })

  it('refreshes keys once for an unknown key id', async () => {
    const calls: boolean[] = []
    const token = await signJwt({ claims: accessClaims() })

    const keys: AccessKeySource = {
      getKeys: async (forceRefresh = false) => {
        calls.push(forceRefresh)
        return forceRefresh ? [TEST_ACCESS_PUBLIC_JWK] : []
      },
    }

    await expect(verify(token, { keys })).resolves.toBeTruthy()
    expect(calls).toEqual([false, true])
  })

  it('rejects a key id that is still missing after refresh', async () => {
    const token = await signJwt({ claims: accessClaims() })
    expect(await rejectionCode(verify(token, { keys: staticKeys([]) }))).toBe('key_not_found')
  })
})

describe('createAccessKeySource', () => {
  const jwks = { keys: [TEST_ACCESS_PUBLIC_JWK] }

  it('caches keys and rate-limits forced refreshes', async () => {
    let clock = 1_000_000
    let fetches = 0
    const source = createAccessKeySource({
      jwksUrl: 'https://team.cloudflareaccess.com/cdn-cgi/access/certs',
      fetchKeys: async () => {
        fetches += 1
        return jsonResponse(jwks)
      },
      now: () => clock,
      cacheTtlMs: 10_000,
      refreshCooldownMs: 1_000,
    })

    await source.getKeys(false)
    expect(fetches).toBe(1)

    clock += 500
    await source.getKeys(false)
    await source.getKeys(true)
    expect(fetches).toBe(1)

    clock += 1_000
    await source.getKeys(true)
    expect(fetches).toBe(2)

    clock += 10_000
    await source.getKeys(false)
    expect(fetches).toBe(3)
  })

  it('coalesces concurrent key fetches', async () => {
    let fetches = 0
    let resolveFetch: (response: Response) => void = () => {}
    const source = createAccessKeySource({
      jwksUrl: 'https://team.cloudflareaccess.com/cdn-cgi/access/certs',
      fetchKeys: () => {
        fetches += 1
        return new Promise<Response>((resolve) => {
          resolveFetch = resolve
        })
      },
    })

    const first = source.getKeys(false)
    const second = source.getKeys(false)
    resolveFetch(jsonResponse(jwks))
    const [keysA, keysB] = await Promise.all([first, second])

    expect(fetches).toBe(1)
    expect(keysA).toEqual(keysB)
  })

  it('fails closed on upstream errors and invalid key sets', async () => {
    const failing = createAccessKeySource({
      jwksUrl: 'https://team.cloudflareaccess.com/cdn-cgi/access/certs',
      fetchKeys: async () => jsonResponse({}, 503),
    })
    expect(await rejectionCode(failing.getKeys())).toBe('jwks_unavailable')

    const malformed = createAccessKeySource({
      jwksUrl: 'https://team.cloudflareaccess.com/cdn-cgi/access/certs',
      fetchKeys: async () => jsonResponse({ keys: 'not-an-array' }),
    })
    expect(await rejectionCode(malformed.getKeys())).toBe('invalid_jwks')

    const noUsableKeys = createAccessKeySource({
      jwksUrl: 'https://team.cloudflareaccess.com/cdn-cgi/access/certs',
      fetchKeys: async () => jsonResponse({ keys: [{ kty: 'EC', kid: 'ec-key' }] }),
    })
    expect(await rejectionCode(noUsableKeys.getKeys())).toBe('invalid_jwks')
  })
})

describe('resolveAccessConfig', () => {
  const env = (overrides: Partial<Env>): Env => ({ APP_ENV: 'staging', ...overrides }) as Env

  it('requires a hostname-only team domain and a real audience tag', () => {
    expect(
      resolveAccessConfig(
        env({ ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN, ACCESS_AUD: TEST_ACCESS_AUD }),
      ),
    ).toEqual({
      ok: true,
      config: { teamDomain: TEST_TEAM_DOMAIN, audience: TEST_ACCESS_AUD },
    })

    expect(
      resolveAccessConfig(env({ ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: TEST_ACCESS_AUD })),
    ).toEqual({
      ok: false,
      reason: 'access_config_team_domain_invalid',
    })
    expect(
      resolveAccessConfig(
        env({ ACCESS_TEAM_DOMAIN: `https://${TEST_TEAM_DOMAIN}`, ACCESS_AUD: TEST_ACCESS_AUD }),
      ),
    ).toEqual({ ok: false, reason: 'access_config_team_domain_invalid' })
    expect(
      resolveAccessConfig(
        env({
          ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN,
          ACCESS_AUD: 'REPLACE_WITH_STAGING_ACCESS_AUD',
        }),
      ),
    ).toEqual({ ok: false, reason: 'access_config_aud_missing' })
  })
})

describe('checkAccess', () => {
  const baseEnv = (overrides: Partial<Env> = {}): Env =>
    ({
      APP_ENV: 'staging',
      ACCESS_REQUIRED: 'true',
      ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN,
      ACCESS_AUD: TEST_ACCESS_AUD,
      ...overrides,
    }) as Env

  const request = (token?: string): Request =>
    new Request('https://amigosecreto-staging.filipefariasc.dev/', {
      headers: token ? { [ACCESS_HEADER]: token } : {},
    })

  it('is a no-op unless ACCESS_REQUIRED is exactly true', async () => {
    await expect(checkAccess(request(), baseEnv({ ACCESS_REQUIRED: 'false' }))).resolves.toEqual({
      allowed: true,
      identity: null,
    })
    await expect(checkAccess(request(), baseEnv({ ACCESS_REQUIRED: undefined }))).resolves.toEqual({
      allowed: true,
      identity: null,
    })
  })

  it('fails closed on missing configuration', async () => {
    await expect(
      checkAccess(request(), baseEnv({ ACCESS_AUD: 'REPLACE_WITH_STAGING_ACCESS_AUD' })),
    ).resolves.toEqual({ allowed: false, reason: 'access_config_aud_missing' })
    await expect(
      checkAccess(request(), baseEnv({ ACCESS_TEAM_DOMAIN: undefined })),
    ).resolves.toEqual({ allowed: false, reason: 'access_config_team_domain_invalid' })
  })

  it('fails closed when the Access header is missing', async () => {
    await expect(checkAccess(request(), baseEnv())).resolves.toEqual({
      allowed: false,
      reason: 'access_jwt_missing',
    })
  })

  it('allows a valid token and denies invalid tokens without exposing them', async () => {
    const token = await signJwt({ claims: accessClaims() })
    await expect(
      checkAccess(request(token), baseEnv(), {
        keys: staticKeys(),
        now: TEST_ACCESS_NOW,
      }),
    ).resolves.toEqual({
      allowed: true,
      identity: { subject: 'user-123', email: 'person@example.com' },
    })

    const expiredToken = await signJwt({
      claims: accessClaims({
        exp: Math.floor(TEST_ACCESS_NOW.getTime() / 1000) - 120,
      }),
    })
    const denied = await checkAccess(request(expiredToken), baseEnv(), {
      keys: staticKeys(),
      now: TEST_ACCESS_NOW,
    })
    expect(denied).toEqual({ allowed: false, reason: 'token_expired' })
    expect(JSON.stringify(denied)).not.toContain(expiredToken)
  })
})
