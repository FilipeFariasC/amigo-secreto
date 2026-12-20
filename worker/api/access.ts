import type { RequestContext } from '../context'
import { requireUser } from '../context'
import { findEvent, type EventRow } from '../data/events'
import { findMembership, type ParticipantWithUser } from '../data/participants'
import type { UserRow } from '../data/users'
import { conflict, forbidden, gone, notFound } from '../http/errors'

export interface EventAccess {
  user: UserRow
  event: EventRow
  membership: ParticipantWithUser
}

/** Non-members receive 404 so event existence is not disclosed. */
export const requireEventAccess = async (context: RequestContext): Promise<EventAccess> => {
  const user = requireUser(context)
  const eventId = context.params.eventId ?? ''

  const event = await findEvent(context.env.DB, eventId)
  if (!event) throw notFound('event_not_found', 'Event not found.')

  const membership = await findMembership(context.env.DB, eventId, user.id)
  if (!membership || membership.status !== 'accepted') {
    throw notFound('event_not_found', 'Event not found.')
  }

  if (event.status === 'archived') {
    throw gone('event_archived', 'This event is no longer visible.')
  }

  return { user, event, membership }
}

export const requireOrganizer = (access: EventAccess): void => {
  if (access.membership.role !== 'organizer') {
    throw forbidden('organizer_only', 'Only the organizer can do that.')
  }
}

/**
 * Rejects every mutation of a cancelled event. Reads stay available to accepted
 * members so the cancelled event remains a read-only record.
 */
export const requireActiveEvent = (access: EventAccess): void => {
  if (access.event.cancelled_at) {
    throw conflict('event_cancelled', 'This event was cancelled.')
  }
}
