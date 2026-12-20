import { describe, expect, it } from 'vitest'

import type { ApiProblem } from '../../shared/types'
import { consumeRateLimit, RATE_LIMITS } from '../../worker/http/rate-limit'
import { createEvent, fetchApp, ORIGIN, signIn } from './helpers'
import { testEnv } from './setup'

describe('rate limit buckets', () => {
  it('allows up to the limit inside a window and blocks the next request', async () => {
    const rule = { name: 'test-consume', limit: 3, windowSeconds: 60 }
    const now = new Date('2026-01-01T00:00:10.000Z')

    const decisions = []
    for (let attempt = 0; attempt < 4; attempt += 1) {
      decisions.push(await consumeRateLimit(testEnv.DB, rule, 'subject-a', now))
    }

    expect(decisions.map((decision) => decision.allowed)).toEqual([true, true, true, false])
    expect(decisions[3]?.retryAfterSeconds).toBe(50)
  })

  it('starts a fresh window at the boundary', async () => {
    const rule = { name: 'test-window', limit: 1, windowSeconds: 60 }

    const before = await consumeRateLimit(
      testEnv.DB,
      rule,
      'subject-b',
      new Date('2026-01-01T00:00:59.000Z'),
    )
    const after = await consumeRateLimit(
      testEnv.DB,
      rule,
      'subject-b',
      new Date('2026-01-01T00:01:00.000Z'),
    )

    expect(before.allowed).toBe(true)
    expect(after.allowed).toBe(true)
  })

  it('keeps subjects independent', async () => {
    const rule = { name: 'test-subjects', limit: 1, windowSeconds: 60 }
    const now = new Date('2026-01-01T00:00:10.000Z')

    expect((await consumeRateLimit(testEnv.DB, rule, 'first', now)).allowed).toBe(true)
    expect((await consumeRateLimit(testEnv.DB, rule, 'second', now)).allowed).toBe(true)
    expect((await consumeRateLimit(testEnv.DB, rule, 'first', now)).allowed).toBe(false)
  })
})

describe('rate limit enforcement over HTTP', () => {
  it('returns problem+json with retry-after once an IP exceeds a limit', async () => {
    const ip = '203.0.113.9'
    const request = (email: string) =>
      fetchApp('/api/auth/dev', {
        method: 'POST',
        headers: {
          'CF-Connecting-IP': ip,
          origin: ORIGIN,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email, name: 'Rate Limited' }),
      })

    for (let attempt = 0; attempt < RATE_LIMITS.devLogin.limit; attempt += 1) {
      const response = await request(`rate-limit-ip-${attempt}@example.com`)
      expect(response.status).toBe(200)
    }

    const blocked = await request('rate-limit-ip-blocked@example.com')
    const problem = (await blocked.json()) as ApiProblem

    expect(blocked.status).toBe(429)
    expect(problem.code).toBe('rate_limited')
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  it('limits event creation per user', async () => {
    const client = await signIn('rate-limit-events@example.com', 'Rate Limited')

    for (let index = 0; index < RATE_LIMITS.createEvent.limit; index += 1) {
      await createEvent(client, { title: `Rate limit event ${index}` })
    }

    // The limiter runs before body validation, so an empty body is enough here.
    const blocked = await client.post('/api/events', {})
    const problem = (await blocked.json()) as ApiProblem

    expect(blocked.status).toBe(429)
    expect(problem.code).toBe('rate_limited')
  })
})
