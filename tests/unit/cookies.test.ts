import { describe, expect, it } from 'vitest'

import type { Env } from '../../worker/env'
import {
  clearedOAuthStateCookie,
  OAUTH_STATE_COOKIE,
  oauthStateCookie,
} from '../../worker/http/cookies'

const envWithOrigin = (origin: string): Env => ({ APP_ORIGIN: origin }) as Env

describe('OAuth browser binding cookie', () => {
  it('is HttpOnly, Lax, scoped to the Google auth routes, and Secure on HTTPS', () => {
    const cookie = oauthStateCookie(envWithOrigin('https://app.example'), 'binding-value', 600)

    expect(cookie).toContain(`${OAUTH_STATE_COOKIE}=binding-value`)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/api/auth/google')
    expect(cookie).toContain('Max-Age=600')
    expect(cookie).toContain('Secure')
  })

  it('omits Secure on plain-HTTP local development', () => {
    const cookie = oauthStateCookie(envWithOrigin('http://localhost:8787'), 'binding-value', 600)
    expect(cookie).not.toContain('Secure')
  })

  it('clears with the same name, path, and flags', () => {
    const cookie = clearedOAuthStateCookie(envWithOrigin('https://app.example'))

    expect(cookie).toContain(`${OAUTH_STATE_COOKIE}=;`)
    expect(cookie).toContain('Path=/api/auth/google')
    expect(cookie).toContain('Max-Age=0')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
  })
})
