import type { EventStatus } from '../../shared/types'

/** The lifecycle fields every event row carries. */
export interface EventLifecycle {
  status: EventStatus
  cancelled_at: string | null
  confirmed_at: string | null
}

/**
 * Cancellation and confirmation are overlays stored in timestamp columns,
 * because the CHECK-constrained `status` column cannot gain a value without
 * rebuilding the events table. Everything that reasons about an event's state
 * must go through this function instead of reading `status` directly.
 *
 * Precedence: cancelled > archived > confirmed > raw status.
 */
export const effectiveEventStatus = (event: EventLifecycle): EventStatus => {
  if (event.cancelled_at) return 'cancelled'
  if (event.status === 'archived') return 'archived'
  if (event.status === 'drawn' && event.confirmed_at !== null) return 'confirmed'
  return event.status
}

export const isEventCancelled = (event: Pick<EventLifecycle, 'cancelled_at'>): boolean =>
  event.cancelled_at !== null

/** True between the first draw and the organizer's confirmation. */
export const isProvisionalDraw = (event: EventLifecycle): boolean =>
  !event.cancelled_at && event.status === 'drawn' && event.confirmed_at === null

/** Revocation reason recorded when an event is cancelled. */
export const CANCELLATION_REVOKE_REASON = 'event_cancelled'

/** Revocation reason recorded when the organizer confirms the draw. */
export const CONFIRMATION_REVOKE_REASON = 'event_confirmed'
