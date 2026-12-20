import { describe, expect, it } from 'vitest'

import type { EventSummary } from '../../shared/types'
import { classifyEvent, filterEvents } from '../../src/lib/eventFilters'

const now = new Date('2029-12-31T12:00:00.000Z')

const event = (overrides: Partial<EventSummary> = {}): EventSummary => ({
  id: 'event-1',
  title: 'Event',
  startsAt: '2030-01-01T00:00:00.000Z',
  timezone: 'UTC',
  status: 'collecting',
  role: 'organizer',
  ...overrides,
})

describe('dashboard event filters', () => {
  it('classifies future events as active and started events as past', () => {
    expect(classifyEvent(event(), now)).toBe('active')
    expect(classifyEvent(event({ startsAt: now.toISOString() }), now)).toBe('past')
    expect(classifyEvent(event({ startsAt: '2029-12-31T11:59:59.999Z' }), now)).toBe('past')
  })

  it('puts cancelled events in their own bucket regardless of the start date', () => {
    expect(classifyEvent(event({ status: 'cancelled' }), now)).toBe('cancelled')
    expect(
      classifyEvent(event({ status: 'cancelled', startsAt: '2020-01-01T00:00:00.000Z' }), now),
    ).toBe('cancelled')
  })

  it('filters by situation and role without reordering', () => {
    const events = [
      event({ id: 'active-organizer' }),
      event({ id: 'active-participant', role: 'participant' }),
      event({ id: 'past-organizer', startsAt: '2029-01-01T00:00:00.000Z' }),
      event({ id: 'cancelled-participant', status: 'cancelled', role: 'participant' }),
    ]

    const ids = (filters: Parameters<typeof filterEvents>[1]): string[] =>
      filterEvents(events, filters, now).map((item) => item.id)

    expect(ids({ status: 'active', role: 'all' })).toEqual([
      'active-organizer',
      'active-participant',
    ])
    expect(ids({ status: 'active', role: 'participant' })).toEqual(['active-participant'])
    expect(ids({ status: 'past', role: 'all' })).toEqual(['past-organizer'])
    expect(ids({ status: 'cancelled', role: 'all' })).toEqual(['cancelled-participant'])
    expect(ids({ status: 'cancelled', role: 'organizer' })).toEqual([])
  })
})
