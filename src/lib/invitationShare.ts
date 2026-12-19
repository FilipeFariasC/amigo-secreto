import type { InvitationStatus } from '@shared/types'

export interface InvitationShareDetails {
  eventTitle: string
  deadline: string
  organizerName: string
  inviteUrl: string
}

export interface ShareableInvitation {
  status: InvitationStatus
  expiresAt: string
}

/**
 * Whether the organizer can still share the link: pending and strictly before
 * the invitation deadline (the same boundary the Worker uses for expiry).
 */
export const isShareableInvitation = (invitation: ShareableInvitation, nowMs: number): boolean =>
  invitation.status === 'pending' && new Date(invitation.expiresAt).getTime() > nowMs

export const invitationShareMessage = (details: InvitationShareDetails): string =>
  [
    `Amigo Secreto “${details.eventTitle}” · confirme até ${details.deadline}`,
    `Convite de ${details.organizerName}`,
    details.inviteUrl,
  ].join('\n')

export const whatsappInviteShareUrl = (details: InvitationShareDetails): string =>
  `https://wa.me/?text=${encodeURIComponent(invitationShareMessage(details))}`
