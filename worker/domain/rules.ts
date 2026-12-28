import type { EventStatus } from '../../shared/types'

export const MIN_DRAW_PARTICIPANTS = 4

export type DrawBlocker = 'event_not_collecting' | 'not_enough_participants' | 'already_drawn'

export interface DrawEligibilityInput {
  status: EventStatus
  acceptedCount: number
}

export const drawBlocker = (input: DrawEligibilityInput): DrawBlocker | null => {
  if (input.status === 'drawn' || input.status === 'confirmed' || input.status === 'archived') {
    return 'already_drawn'
  }
  if (input.status !== 'collecting') return 'event_not_collecting'
  if (input.acceptedCount < MIN_DRAW_PARTICIPANTS) return 'not_enough_participants'
  return null
}

export type InvitationWindow = 'collecting' | 'post_draw' | 'closed'

export interface InvitationWindowInput {
  status: EventStatus
  cancelled_at: string | null
  confirmed_at: string | null
  starts_at: string
  invitation_deadline: string
}

/**
 * Invitation operations follow the invitation deadline before the draw. While
 * the draw is provisional (not confirmed), only personal invitations remain
 * possible and they expire at the event start.
 */
export const invitationWindow = (event: InvitationWindowInput, now: Date): InvitationWindow => {
  if (event.cancelled_at) return 'closed'
  if (event.status === 'collecting') {
    return new Date(event.invitation_deadline).getTime() <= now.getTime() ? 'closed' : 'collecting'
  }
  if (event.status === 'drawn' && event.confirmed_at === null) {
    return new Date(event.starts_at).getTime() <= now.getTime() ? 'closed' : 'post_draw'
  }
  return 'closed'
}

export type InvitationState = 'available' | 'consumed' | 'revoked' | 'expired'

export interface InvitationStateInput {
  consumedAt: string | null
  revokedAt: string | null
  expiresAt: string
}

export const invitationState = (invitation: InvitationStateInput, now: Date): InvitationState => {
  if (invitation.revokedAt) return 'revoked'
  if (invitation.consumedAt) return 'consumed'
  if (new Date(invitation.expiresAt).getTime() <= now.getTime()) return 'expired'
  return 'available'
}

export const invitationStatusLabel = (
  invitation: InvitationStateInput,
  now: Date,
): 'pending' | 'accepted' | 'revoked' | 'expired' => {
  switch (invitationState(invitation, now)) {
    case 'available':
      return 'pending'
    case 'consumed':
      return 'accepted'
    case 'revoked':
      return 'revoked'
    default:
      return 'expired'
  }
}
