import { afterEach, describe, expect, it, vi } from 'vitest'

import { handleRequest } from '../../worker/app'
import { ACCESS_HEADER, type AccessKeySource } from '../../worker/auth/access'
import type { Env } from '../../worker/env'
import type { ApiProblem } from '../../shared/types'
import { TEST_ACCESS_PUBLIC_JWK } from '../fixtures/accessKeys'
import {
  TEST_ACCESS_AUD,
  TEST_ACCESS_NOW,
  TEST_TEAM_DOMAIN,
  accessClaims,
  signJwt,
} from '../fixtures/jwt'
import { ORIGIN } from './helpers'
import { testEnv } from './setup'

const staticKeys: AccessKeySource = {
  getKeys: async () => [TEST_ACCESS_PUBLIC_JWK],
}

const executionContext = {} as ExecutionContext

interface TestHarness {
  env: Env
  calls: { assets: number }
}

const harness = (overrides: Partial<Env> = {}): TestHarness => {
  const calls = { assets: 0 }
  const assets = {
    fetch: async () => {
      calls.assets += 1
      return new Response('<html>spa</html>', {
        headers: { 'content-type': 'text/html' },
      })
    },
  } as unknown as Fetcher

  const env = {
    DB: testEnv.DB,
    ARCHIVE: testEnv.ARCHIVE,
    ASSETS: assets,
    APP_ENV: 'staging',
    APP_ORIGIN: 'https://amigosecreto-staging.filipefariasc.dev',
    ACCESS_REQUIRED: 'true',
    ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN,
    ACCESS_AUD: TEST_ACCESS_AUD,
    ...overrides,
  } as Env

  return { env, calls }
}

const accessRequest = (path: string, token?: string): Request =>
  new Request(`${ORIGIN}${path}`, {
    headers: token ? { [ACCESS_HEADER]: token } : {},
  })

describe('Cloudflare Access gate', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('blocks API routes with problem+json when the header is missing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { env } = harness()

    const response = await handleRequest(accessRequest('/api/health'), env, executionContext)

    const problem = (await response.json()) as ApiProblem
    expect(response.status).toBe(403)
    expect(response.headers.get('content-type')).toContain('application/problem+json')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(problem.code).toBe('access_denied')
    expect(warn).toHaveBeenCalledWith(
      JSON.stringify({ level: 'warn', event: 'access_denied', reason: 'access_jwt_missing' }),
    )
  })

  it('gates static SPA routes before the asset binding runs', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { env, calls } = harness()

    const response = await handleRequest(accessRequest('/invite/abc'), env, executionContext)

    expect(response.status).toBe(403)
    expect(calls.assets).toBe(0)
  })

  it('lets a valid Access token reach static assets and the API', async () => {
    const { env, calls } = harness()
    const token = await signJwt({ claims: accessClaims() })
    const options = { keys: staticKeys, now: TEST_ACCESS_NOW }

    const page = await handleRequest(
      accessRequest('/events/123', token),
      env,
      executionContext,
      options,
    )
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('spa')
    expect(calls.assets).toBe(1)

    const health = await handleRequest(
      accessRequest('/api/health', token),
      env,
      executionContext,
      options,
    )
    expect(health.status).toBe(200)
  })

  it('blocks invalid tokens without leaking them in the response', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { env, calls } = harness()
    const token = await signJwt({
      claims: accessClaims({
        exp: Math.floor(TEST_ACCESS_NOW.getTime() / 1000) - 120,
      }),
    })

    const response = await handleRequest(
      accessRequest('/api/health', token),
      env,
      executionContext,
      { keys: staticKeys, now: TEST_ACCESS_NOW },
    )
    const body = await response.text()

    expect(response.status).toBe(403)
    expect(calls.assets).toBe(0)
    expect(body).toContain('access_denied')
    expect(body).not.toContain(token)
  })

  it('fails closed when staging keeps the placeholder audience', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { env } = harness({ ACCESS_AUD: 'REPLACE_WITH_STAGING_ACCESS_AUD' })
    const token = await signJwt({ claims: accessClaims() })

    const response = await handleRequest(
      accessRequest('/api/health', token),
      env,
      executionContext,
      { keys: staticKeys, now: TEST_ACCESS_NOW },
    )

    await expect(response.json()).resolves.toMatchObject({ code: 'access_denied' })
    expect(response.status).toBe(403)
  })

  it('leaves production public when ACCESS_REQUIRED is false', async () => {
    const { env, calls } = harness({
      APP_ENV: 'production',
      APP_ORIGIN: 'https://amigosecreto.filipefariasc.dev',
      ACCESS_REQUIRED: 'false',
      ACCESS_TEAM_DOMAIN: undefined,
      ACCESS_AUD: undefined,
    })

    const page = await handleRequest(accessRequest('/event/123'), env, executionContext)
    expect(page.status).toBe(200)
    expect(calls.assets).toBe(1)

    const health = await handleRequest(accessRequest('/api/health'), env, executionContext)
    expect(health.status).toBe(200)
  })
})
