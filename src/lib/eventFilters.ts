import type { EventSummary, ParticipantRole } from '@shared/types'

/** Dashboard situation filter. Cancelled wins over the date-based buckets. */
export type EventStatusFilter = 'active' | 'cancelled' | 'past'
export type EventRoleFilter = 'all' | ParticipantRole

export interface EventFilters {
  status: EventStatusFilter
  role: EventRoleFilter
}

const isAtOrAfterStart = (event: EventSummary, now: Date): boolean =>
  new Date(event.startsAt).getTime() <= now.getTime()

export const classifyEvent = (event: EventSummary, now: Date): EventStatusFilter => {
  if (event.status === 'cancelled') return 'cancelled'
  return isAtOrAfterStart(event, now) ? 'past' : 'active'
}

/** Pure, synchronous filtering; the API response stays untouched. */
export const filterEvents = (
  events: EventSummary[],
  filters: EventFilters,
  now: Date,
): EventSummary[] =>
  events.filter(
    (event) =>
      classifyEvent(event, now) === filters.status &&
      (filters.role === 'all' || event.role === filters.role),
  )
