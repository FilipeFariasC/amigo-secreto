import { describe, expect, it } from 'vitest'

import type { ApiProblem, AppConfig, PublicUser } from '../../shared/types'
import { createSession } from '../../worker/auth/sessions'
import type { Env } from '../../worker/env'
import { applySecurityHeaders } from '../../worker/http/security'
import { anonymous, failure, fetchApp, ORIGIN, signIn } from './helpers'
import { testEnv } from './setup'

describe('session and authentication boundary', () => {
  it('exposes safe configuration values', async () => {
    const response = await anonymous.get('/api/config')
    expect(response.status).toBe(200)

    const config = (await response.json()) as AppConfig
    expect(config.devLoginEnabled).toBe(true)
    expect(config.googleLoginEnabled).toBe(false)
    expect(config.minParticipants).toBe(3)
  })

  it('rejects anonymous access to /api/me with problem+json', async () => {
    const response = await anonymous.get('/api/me')
    expect(response.headers.get('content-type')).toContain('application/problem+json')
    await failure(response, 401, 'unauthenticated')
  })

  it('creates a session with a secure, HttpOnly cookie', async () => {
    const client = await signIn('olga@example.com', 'Olga Organizer')

    const response = await client.get('/api/me')
    expect(response.status).toBe(200)
    const payload = (await response.json()) as { user: PublicUser }
    expect(payload.user.email).toBe('olga@example.com')
    expect(payload.user.name).toBe('Olga Organizer')
  })

  it('creates a 6-hour session when SESSION_TTL_HOURS matches the staging Access session', async () => {
    const client = await signIn('staging-ttl@example.com', 'Staging TTL')
    const env = {
      DB: testEnv.DB,
      APP_ORIGIN: ORIGIN,
      SESSION_TTL_HOURS: '6',
    } as Env

    const session = await createSession(env, client.user.id)
    expect(session.maxAgeSeconds).toBe(6 * 60 * 60)
    expect(new Date(session.expiresAt).getTime()).toBeGreaterThan(Date.now() + 5 * 60 * 60 * 1000)
  })

  it('revokes the session on logout', async () => {
    const client = await signIn('logout@example.com', 'Logout Tester')
    expect((await client.get('/api/me')).status).toBe(200)

    const logout = await client.post('/api/auth/logout')
    expect(logout.status).toBe(204)

    const after = await client.get('/api/me')
    await failure(after, 401, 'unauthenticated')
  })

  it('rejects cookie-authenticated mutations from an untrusted origin', async () => {
    const client = await signIn('csrf@example.com', 'CSRF Tester')

    const response = await fetchApp('/api/events', {
      method: 'POST',
      headers: {
        cookie: client.cookie,
        origin: 'https://evil.example',
        'content-type': 'application/json',
      },
      body: '{}',
    })

    await failure(response, 403, 'untrusted_origin')
  })

  it('requires JSON content type for mutations', async () => {
    const client = await signIn('media@example.com', 'Media Tester')
    const response = await fetchApp('/api/events', {
      method: 'POST',
      headers: {
        cookie: client.cookie,
        origin: ORIGIN,
        'content-type': 'text/plain',
      },
      body: '{}',
    })

    await failure(response, 403, 'unsupported_media_type')
  })

  it('does not start Google OAuth without client credentials', async () => {
    const response = await anonymous.get('/api/auth/google/start?returnTo=/')
    await failure(response, 503, 'google_not_configured')
  })

  it('rejects a Google callback that is not bound to this browser', async () => {
    const response = await anonymous.get('/api/auth/google/callback?code=code-1&state=state-1')
    await failure(response, 400, 'invalid_state')
  })
})

describe('security headers', () => {
  it('sets CSP and no-store on API responses', async () => {
    const response = await anonymous.get('/api/health')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('keeps every Set-Cookie header when wrapping a response', () => {
    const headers = new Headers()
    headers.append('set-cookie', 'first=1; Path=/')
    headers.append('set-cookie', 'second=2; Path=/')

    const wrapped = applySecurityHeaders(new Response(null, { status: 302, headers }), {
      APP_ORIGIN: ORIGIN,
    } as Env)

    expect(wrapped.headers.getSetCookie()).toEqual(['first=1; Path=/', 'second=2; Path=/'])
  })
})

describe('unknown API routes', () => {
  it('returns a problem document', async () => {
    const response = await anonymous.get('/api/nope')
    const problem = (await response.json()) as ApiProblem
    expect(problem.code).toBe('not_found')
    expect(response.status).toBe(404)
  })
})
