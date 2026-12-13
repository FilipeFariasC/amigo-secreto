import { describe, expect, it } from 'vitest'

import {
  addDays,
  InvalidLocalTimeError,
  isTimeZoneSupported,
  zonedDateTimeToUtc,
} from '../../worker/domain/time'

describe('zonedDateTimeToUtc', () => {
  it('converts São Paulo wall time to UTC (UTC-3, no DST)', () => {
    expect(zonedDateTimeToUtc('2026-12-24T20:00', 'America/Sao_Paulo').toISOString()).toBe(
      '2026-12-24T23:00:00.000Z',
    )
  })

  it('keeps UTC wall time unchanged', () => {
    expect(zonedDateTimeToUtc('2026-01-01T00:00', 'UTC').toISOString()).toBe(
      '2026-01-01T00:00:00.000Z',
    )
  })

  it('handles European summer time', () => {
    expect(zonedDateTimeToUtc('2026-07-01T12:00', 'Europe/Lisbon').toISOString()).toBe(
      '2026-07-01T11:00:00.000Z',
    )
  })

  it('rejects a wall time that does not exist because of the DST gap', () => {
    // US spring-forward: 2026-03-08 02:30 does not exist in New York.
    expect(() => zonedDateTimeToUtc('2026-03-08T02:30', 'America/New_York')).toThrow(
      InvalidLocalTimeError,
    )
  })

  it('resolves an ambiguous wall time during the DST fold to the earlier instant', () => {
    // US fall-back: 2026-11-01 01:30 happens twice; the first is EDT (UTC-4).
    expect(zonedDateTimeToUtc('2026-11-01T01:30', 'America/New_York').toISOString()).toBe(
      '2026-11-01T05:30:00.000Z',
    )
  })

  it('rejects an invalid calendar date', () => {
    expect(() => zonedDateTimeToUtc('2026-02-30T10:00', 'UTC')).toThrow(InvalidLocalTimeError)
  })

  it('rejects an unknown timezone', () => {
    expect(() => zonedDateTimeToUtc('2026-12-24T20:00', 'Mars/Olympus')).toThrow(
      InvalidLocalTimeError,
    )
  })

  it('validates timezone support', () => {
    expect(isTimeZoneSupported('America/Sao_Paulo')).toBe(true)
    expect(isTimeZoneSupported('Nowhere/Nothing')).toBe(false)
  })

  it('adds days without mutating the input instant', () => {
    const base = new Date('2026-01-01T00:00:00.000Z')
    expect(addDays(base, 90).toISOString()).toBe('2026-04-01T00:00:00.000Z')
    expect(base.toISOString()).toBe('2026-01-01T00:00:00.000Z')
  })
})
