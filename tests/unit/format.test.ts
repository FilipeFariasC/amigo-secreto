import { describe, expect, it } from 'vitest'

import {
  formatDateTime,
  formatDateTimeWithZone,
  initials,
  timezoneOptions,
  viewerTimeZone,
} from '../../src/lib/format'
import { isDevLoginEnabled } from '../../worker/env'
import type { Env } from '../../worker/env'

describe('format helpers', () => {
  it('renders an instant in the event timezone', () => {
    const text = formatDateTime('2026-12-24T23:00:00.000Z', 'America/Sao_Paulo', 'en-US')
    expect(text).toContain('8:00')
    expect(text).toContain('2026')
  })

  it('renders the same instant differently in another timezone', () => {
    const saoPaulo = formatDateTime('2026-12-24T23:00:00.000Z', 'America/Sao_Paulo', 'en-US')
    const tokyo = formatDateTime('2026-12-24T23:00:00.000Z', 'Asia/Tokyo', 'en-US')
    expect(saoPaulo).not.toBe(tokyo)
  })

  it('includes the timezone name', () => {
    expect(formatDateTimeWithZone('2026-12-24T23:00:00.000Z', 'UTC', 'en-US')).toContain('UTC')
  })

  it('uses pt-BR as the default locale', () => {
    const instant = '2026-12-24T23:00:00.000Z'
    expect(formatDateTime(instant, 'UTC')).not.toBe(formatDateTime(instant, 'UTC', 'en-US'))
  })

  it('builds initials safely', () => {
    expect(initials('Ana Maria Silva')).toBe('AM')
    expect(initials('Ana')).toBe('A')
    expect(initials('   ')).toBe('?')
  })

  it('returns a usable viewer timezone and option list', () => {
    expect(viewerTimeZone().length).toBeGreaterThan(0)
    const zones = timezoneOptions()
    if (zones.length > 0) expect(zones).toContain('UTC')
  })
})

describe('dev login gating', () => {
  const base = { APP_ENV: 'development', ALLOW_DEV_LOGIN: 'true' } as Env

  it('is enabled outside production', () => {
    expect(isDevLoginEnabled(base)).toBe(true)
  })

  it('is always disabled in production', () => {
    expect(isDevLoginEnabled({ ...base, APP_ENV: 'production' })).toBe(false)
  })

  it('respects the explicit flag', () => {
    expect(isDevLoginEnabled({ ...base, ALLOW_DEV_LOGIN: 'false' })).toBe(false)
  })
})
