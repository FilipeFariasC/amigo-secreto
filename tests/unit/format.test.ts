import { describe, expect, it } from 'vitest'

import {
  formatDateTime,
  formatDateTimeWithZone,
  initials,
  timezoneOptions,
  toDateTimeLocalInput,
  viewerTimeZone,
} from '../../src/lib/format'
import { zonedDateTimeToUtc } from '../../worker/domain/time'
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

describe('toDateTimeLocalInput', () => {
  it('formats a UTC instant as wall time in the event timezone', () => {
    expect(toDateTimeLocalInput('2030-12-24T23:00:00.000Z', 'America/Sao_Paulo')).toBe(
      '2030-12-24T20:00',
    )
    expect(toDateTimeLocalInput('2030-12-24T23:00:00.000Z', 'Asia/Tokyo')).toBe('2030-12-25T08:00')
    expect(toDateTimeLocalInput('2030-01-01T00:00:00.000Z', 'UTC')).toBe('2030-01-01T00:00')
  })

  it('uses 24-hour midnight and respects daylight-saving offsets', () => {
    expect(toDateTimeLocalInput('2026-11-01T05:30:00.000Z', 'America/New_York')).toBe(
      '2026-11-01T01:30',
    )
    expect(toDateTimeLocalInput('2026-03-08T07:30:00.000Z', 'America/New_York')).toBe(
      '2026-03-08T03:30',
    )
  })

  it('round-trips through the worker wall-clock conversion', () => {
    const instant = '2030-07-01T11:00:00.000Z'
    const local = toDateTimeLocalInput(instant, 'Europe/Lisbon')
    expect(local).toBe('2030-07-01T12:00')
    expect(zonedDateTimeToUtc(local, 'Europe/Lisbon').toISOString()).toBe(instant)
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
