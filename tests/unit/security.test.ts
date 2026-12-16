import { describe, expect, it } from 'vitest'

import { assertTrustedOrigin, safeReturnTo } from '../../worker/http/security'
import { ApiError } from '../../worker/http/errors'
import type { Env } from '../../worker/env'

const env = {
  APP_ENV: 'test',
  APP_ORIGIN: 'https://app.example',
  EXTRA_ALLOWED_ORIGINS: 'http://localhost:5173',
} as Env

const mutationRequest = (headers: Record<string, string>): Request =>
  new Request('https://app.example/api/events', {
    method: 'POST',
    headers,
    body: '{}',
  })

describe('safeReturnTo', () => {
  it('accepts same-site paths', () => {
    expect(safeReturnTo('/events/1?x=1')).toBe('/events/1?x=1')
    expect(safeReturnTo('/invite/abc')).toBe('/invite/abc')
    expect(safeReturnTo('/')).toBe('/')
  })

  it('defaults to the private dashboard when no destination is provided', () => {
    expect(safeReturnTo(null)).toBe('/dashboard')
    expect(safeReturnTo(undefined)).toBe('/dashboard')
  })

  it('rejects open redirects', () => {
    expect(safeReturnTo('https://evil.example')).toBe('/dashboard')
    expect(safeReturnTo('//evil.example')).toBe('/dashboard')
    expect(safeReturnTo('/\\evil.example')).toBe('/dashboard')
    expect(safeReturnTo('javascript:alert(1)')).toBe('/dashboard')
    expect(safeReturnTo('x'.repeat(1000))).toBe('/dashboard')
  })
})

describe('assertTrustedOrigin', () => {
  it('accepts the configured origin with JSON content type', () => {
    expect(() =>
      assertTrustedOrigin(
        mutationRequest({ origin: 'https://app.example', 'content-type': 'application/json' }),
        env,
      ),
    ).not.toThrow()
  })

  it('accepts an explicitly allowed extra origin', () => {
    expect(() =>
      assertTrustedOrigin(
        mutationRequest({ origin: 'http://localhost:5173', 'content-type': 'application/json' }),
        env,
      ),
    ).not.toThrow()
  })

  it('rejects a foreign origin', () => {
    try {
      assertTrustedOrigin(
        mutationRequest({ origin: 'https://evil.example', 'content-type': 'application/json' }),
        env,
      )
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError)
      expect((error as ApiError).code).toBe('untrusted_origin')
    }
  })

  it('rejects non-JSON mutations to force a preflight cross-origin', () => {
    expect(() =>
      assertTrustedOrigin(
        mutationRequest({ origin: 'https://app.example', 'content-type': 'text/plain' }),
        env,
      ),
    ).toThrow(ApiError)
  })
})
