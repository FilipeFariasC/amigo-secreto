import type { EventBudget } from '../../shared/types'
import { listAssignments } from '../data/draws'
import type { EventRow } from '../data/events'
import { findEventBudget, listWishlistsForEvent, toEventBudget } from '../data/gifts'
import { listEventInvitations } from '../data/invitations'
import { listAcceptedParticipants } from '../data/participants'

export interface EventArchiveSnapshot {
  schemaVersion: 4
  archivedAt: string
  budget: EventBudget | null
  event: {
    id: string
    title: string
    description: string | null
    location: string
    timezone: string
    startsAt: string
    invitationDeadline: string
    status: string
    revealToOrganizer: boolean
    drawnAt: string | null
    confirmedAt: string | null
    cancelledAt: string | null
    createdAt: string
  }
  participants: Array<{
    id: string
    userId: string
    name: string
    email: string
    pictureUrl: string | null
    role: string
    status: string
    joinedAt: string
    removedAt: string | null
    wishlist: string | null
  }>
  invitations: Array<{
    id: string
    email: string | null
    createdAt: string
    expiresAt: string
    consumedAt: string | null
    revokedAt: string | null
    emailStatus: string
  }>
  assignments: Array<{
    giverName: string
    receiverName: string
  }>
}

/**
 * Archives contain personal data (names, emails, photos, assignments), so they
 * are stored in a private bucket with SSE-C and are never served by the app.
 * Invitation tokens and token hashes are deliberately excluded.
 */
export const buildEventSnapshot = async (
  db: D1Database,
  event: EventRow,
  archivedAt: string,
): Promise<EventArchiveSnapshot> => {
  const [participants, invitations, assignments, budgetRow, wishlists] = await Promise.all([
    listAcceptedParticipants(db, event.id),
    listEventInvitations(db, event.id),
    listAssignments(db, event.id),
    findEventBudget(db, event.id),
    listWishlistsForEvent(db, event.id),
  ])

  return {
    schemaVersion: 4,
    archivedAt,
    budget: toEventBudget(budgetRow),
    event: {
      id: event.id,
      title: event.title,
      description: event.description,
      location: event.location,
      timezone: event.timezone,
      startsAt: event.starts_at,
      invitationDeadline: event.invitation_deadline,
      status: event.status,
      revealToOrganizer: event.reveal_to_organizer === 1,
      drawnAt: event.drawn_at,
      confirmedAt: event.confirmed_at,
      cancelledAt: event.cancelled_at,
      createdAt: event.created_at,
    },
    participants: participants.map((participant) => ({
      id: participant.id,
      userId: participant.user_id,
      name: participant.name,
      email: participant.email,
      pictureUrl: participant.picture_url,
      role: participant.role,
      status: participant.status,
      joinedAt: participant.joined_at,
      removedAt: participant.removed_at,
      wishlist: wishlists.get(participant.id) ?? null,
    })),
    invitations: invitations.map((invitation) => ({
      id: invitation.id,
      email: invitation.email,
      createdAt: invitation.created_at,
      expiresAt: invitation.expires_at,
      consumedAt: invitation.consumed_at,
      revokedAt: invitation.revoked_at,
      emailStatus: invitation.email_status,
    })),
    assignments: assignments.map((assignment) => ({
      giverName: assignment.giver_name,
      receiverName: assignment.receiver_name,
    })),
  }
}
