import type { EventInvitation } from '@shared/types'

export type InvitationResendState = Pick<
  EventInvitation,
  'kind' | 'email' | 'status' | 'emailDelivery'
>

/**
 * Mirrors the Worker rule: only a personal invitation whose email was actually
 * delivered can be resent. A rejected (`failed`) email needs a new link.
 */
export const canResendInvitationEmail = (invitation: InvitationResendState): boolean =>
  invitation.kind === 'personal' &&
  Boolean(invitation.email) &&
  invitation.status === 'pending' &&
  invitation.emailDelivery === 'sent'
