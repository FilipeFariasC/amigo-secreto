import { requireEventAccess, requireOrganizer } from './access'
import { findAssignmentForParticipant, listAssignments } from '../data/draws'
import { effectiveEventStatus } from '../domain/eventLifecycle'
import { conflict, forbidden, notFound } from '../http/errors'
import { json } from '../http/responses'
import type { RequestContext } from '../context'

export const getMyAssignmentHandler = async (context: RequestContext): Promise<Response> => {
  const { event, membership } = await requireEventAccess(context)

  const status = effectiveEventStatus(event)
  if (status !== 'drawn' && status !== 'confirmed') {
    throw conflict('draw_not_completed', 'Names have not been drawn yet.')
  }

  const assignment = await findAssignmentForParticipant(context.env.DB, event.id, membership.id)
  if (!assignment) throw notFound('assignment_not_found', 'No assignment found for this event.')

  return json({
    assignment: {
      receiverName: assignment.receiver_name,
      receiverPictureUrl: assignment.receiver_picture_url,
      receiverWishlist: assignment.receiver_wishlist,
    },
  })
}

export const listAssignmentsHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)

  const status = effectiveEventStatus(access.event)
  if (status !== 'drawn' && status !== 'confirmed') {
    throw conflict('draw_not_completed', 'Names have not been drawn yet.')
  }
  if (access.event.reveal_to_organizer !== 1) {
    throw forbidden(
      'organizer_reveal_disabled',
      'This event hides the assignment map from the organizer.',
    )
  }

  const assignments = await listAssignments(context.env.DB, access.event.id)
  return json({
    assignments: assignments.map((row) => ({
      giverName: row.giver_name,
      giverPictureUrl: row.giver_picture_url,
      receiverName: row.receiver_name,
      receiverPictureUrl: row.receiver_picture_url,
    })),
  })
}
