import type { EventStatus } from '../../shared/types'

/** The lifecycle fields every event row carries. */
export interface EventLifecycle {
  status: EventStatus
  cancelled_at: string | null
}

/**
 * Cancellation is a terminal overlay stored in `cancelled_at`, because the
 * CHECK-constrained `status` column cannot gain a value without rebuilding the
 * events table. Everything that reasons about an event's state must go through
 * this function instead of reading `status` directly.
 */
export const effectiveEventStatus = (event: EventLifecycle): EventStatus =>
  event.cancelled_at ? 'cancelled' : event.status

export const isEventCancelled = (event: Pick<EventLifecycle, 'cancelled_at'>): boolean =>
  event.cancelled_at !== null

/** Revocation reason recorded when an event is cancelled. */
export const CANCELLATION_REVOKE_REASON = 'event_cancelled'
