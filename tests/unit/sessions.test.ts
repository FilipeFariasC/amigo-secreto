import { describe, expect, it } from 'vitest'

import { sessionMaxAgeSeconds } from '../../worker/auth/sessions'
import type { Env } from '../../worker/env'

const envWith = (overrides: Partial<Env>): Env => ({ APP_ENV: 'test', ...overrides }) as Env

const DAY_SECONDS = 24 * 60 * 60

describe('sessionMaxAgeSeconds', () => {
  it('defaults to 30 days', () => {
    expect(sessionMaxAgeSeconds(envWith({}))).toBe(30 * DAY_SECONDS)
  })

  it('supports SESSION_TTL_DAYS within 1..90 days', () => {
    expect(sessionMaxAgeSeconds(envWith({ SESSION_TTL_DAYS: '7' }))).toBe(7 * DAY_SECONDS)
    expect(sessionMaxAgeSeconds(envWith({ SESSION_TTL_DAYS: '0' }))).toBe(1 * DAY_SECONDS)
    expect(sessionMaxAgeSeconds(envWith({ SESSION_TTL_DAYS: '500' }))).toBe(90 * DAY_SECONDS)
    expect(sessionMaxAgeSeconds(envWith({ SESSION_TTL_DAYS: 'nope' }))).toBe(30 * DAY_SECONDS)
  })

  it('lets SESSION_TTL_HOURS override days, matching a 6-hour Access session', () => {
    expect(sessionMaxAgeSeconds(envWith({ SESSION_TTL_HOURS: '6', SESSION_TTL_DAYS: '30' }))).toBe(
      6 * 60 * 60,
    )
  })

  it('clamps SESSION_TTL_HOURS to 1 hour..90 days', () => {
    expect(sessionMaxAgeSeconds(envWith({ SESSION_TTL_HOURS: '0.1' }))).toBe(60 * 60)
    expect(sessionMaxAgeSeconds(envWith({ SESSION_TTL_HOURS: '999999' }))).toBe(90 * DAY_SECONDS)
  })

  it('falls back to days when SESSION_TTL_HOURS is empty or invalid', () => {
    expect(sessionMaxAgeSeconds(envWith({ SESSION_TTL_HOURS: '', SESSION_TTL_DAYS: '7' }))).toBe(
      7 * DAY_SECONDS,
    )
    expect(
      sessionMaxAgeSeconds(envWith({ SESSION_TTL_HOURS: 'soon', SESSION_TTL_DAYS: '7' })),
    ).toBe(7 * DAY_SECONDS)
  })
})
