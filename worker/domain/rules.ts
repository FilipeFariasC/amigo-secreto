import type { EventStatus } from '../../shared/types'

export const MIN_DRAW_PARTICIPANTS = 3

export type DrawBlocker =
  'event_not_collecting' | 'deadline_not_reached' | 'not_enough_participants' | 'already_drawn'

export interface DrawEligibilityInput {
  status: EventStatus
  deadline: string
  acceptedCount: number
  now: Date
}

export const drawBlocker = (input: DrawEligibilityInput): DrawBlocker | null => {
  if (input.status === 'drawn' || input.status === 'archived') return 'already_drawn'
  if (input.status !== 'collecting') return 'event_not_collecting'
  if (new Date(input.deadline).getTime() > input.now.getTime()) return 'deadline_not_reached'
  if (input.acceptedCount < MIN_DRAW_PARTICIPANTS) return 'not_enough_participants'
  return null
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
