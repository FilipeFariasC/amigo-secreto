import { describe, expect, it } from 'vitest'

import { planScheduleChange, type CurrentEventSchedule } from '../../worker/domain/schedule'

const current: CurrentEventSchedule = {
  timezone: 'UTC',
  startsAt: '2030-12-24T20:00:00.000Z',
  deadline: '2030-12-20T20:00:00.000Z',
}

const now = new Date('2026-12-28T12:00:00.000Z')

describe('planScheduleChange', () => {
  it('resolves wall times in the submitted timezone and reports what changed', () => {
    const result = planScheduleChange(
      current,
      {
        timezone: 'America/Sao_Paulo',
        startsAtLocal: '2030-12-24T20:00',
        deadlineLocal: '2030-12-21T20:00',
      },
      now,
    )

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.change.startsAt.toISOString()).toBe('2030-12-24T23:00:00.000Z')
    expect(result.change.deadline.toISOString()).toBe('2030-12-21T23:00:00.000Z')
    expect(result.change.timezoneChanged).toBe(true)
    expect(result.change.startsAtChanged).toBe(true)
    expect(result.change.deadlineChanged).toBe(true)
  })

  it('reports nothing changed for identical values', () => {
    const result = planScheduleChange(
      current,
      { timezone: 'UTC', startsAtLocal: '2030-12-24T20:00', deadlineLocal: '2030-12-20T20:00' },
      now,
    )

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.change.timezoneChanged).toBe(false)
    expect(result.change.startsAtChanged).toBe(false)
    expect(result.change.deadlineChanged).toBe(false)
  })

  it('rejects an invalid IANA timezone', () => {
    const result = planScheduleChange(
      current,
      {
        timezone: 'Mars/Olympus',
        startsAtLocal: '2030-12-24T20:00',
        deadlineLocal: '2030-12-20T20:00',
      },
      now,
    )

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('invalid_datetime')
  })

  it('rejects a wall time inside a daylight-saving gap', () => {
    const result = planScheduleChange(
      {
        timezone: 'America/New_York',
        startsAt: '2030-03-10T14:00:00.000Z',
        deadline: '2030-03-09T14:00:00.000Z',
      },
      {
        timezone: 'America/New_York',
        startsAtLocal: '2030-03-10T02:30',
        deadlineLocal: '2030-03-09T10:00',
      },
      now,
    )

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('invalid_datetime')
  })

  it('rejects a deadline at or after the event start', () => {
    const result = planScheduleChange(
      current,
      { timezone: 'UTC', startsAtLocal: '2030-12-24T20:00', deadlineLocal: '2030-12-24T20:00' },
      now,
    )

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toMatchObject({ code: 'deadline_after_event', field: 'deadlineLocal' })
  })

  it('rejects an event start in the past', () => {
    const result = planScheduleChange(
      current,
      { timezone: 'UTC', startsAtLocal: '2026-12-28T11:59', deadlineLocal: '2026-12-28T11:00' },
      now,
    )

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toMatchObject({ code: 'starts_at_in_past', field: 'startsAtLocal' })
  })

  it('rejects a changed invitation deadline in the past', () => {
    const result = planScheduleChange(
      current,
      { timezone: 'UTC', startsAtLocal: '2030-12-24T20:00', deadlineLocal: '2026-12-28T11:00' },
      now,
    )

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toMatchObject({ code: 'deadline_in_past', field: 'deadlineLocal' })
  })

  it('keeps an unchanged past deadline valid when only the event start changes', () => {
    const result = planScheduleChange(
      {
        timezone: 'UTC',
        startsAt: '2030-12-24T20:00:00.000Z',
        deadline: '2026-01-01T12:00:00.000Z',
      },
      { timezone: 'UTC', startsAtLocal: '2030-12-25T20:00', deadlineLocal: '2026-01-01T12:00' },
      now,
    )

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.change.startsAtChanged).toBe(true)
    expect(result.change.deadlineChanged).toBe(false)
  })
})
