import type { Env } from '../env'

export interface InvitationEmail {
  idempotencyKey: string
  to: string
  eventTitle: string
  organizerName: string
  inviteUrl: string
  deadline: string
}

export interface EmailTransport {
  sendInvitation(email: InvitationEmail): Promise<'sent' | 'failed'>
}

/**
 * The email Worker is reached through a service binding, never a public URL.
 * Contract (documented in docs/operations.md):
 *   POST https://email.internal/v1/send
 *   { idempotencyKey, template, to, data: { eventTitle, organizerName, inviteUrl, deadline } }
 * A 2xx response means the provider accepted the message.
 * The template ID is an external Worker contract: keep `secret-santa-invitation`
 * until fmail-staging and fmail-production accept a renamed ID. The external
 * Worker owns HTML escaping of the interpolated values.
 */
export const createEmailTransport = (env: Env): EmailTransport | null => {
  const binding = env.EMAIL
  if (!binding) return null

  return {
    async sendInvitation(email: InvitationEmail): Promise<'sent' | 'failed'> {
      try {
        const response = await binding.fetch('https://email.internal/v1/send', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: email.idempotencyKey,
            template: 'secret-santa-invitation',
            to: email.to,
            data: {
              eventTitle: email.eventTitle,
              organizerName: email.organizerName,
              inviteUrl: email.inviteUrl,
              deadline: email.deadline,
            },
          }),
        })

        if (!response.ok) {
          console.warn(
            JSON.stringify({
              level: 'warn',
              event: 'invitation_email_rejected',
              status: response.status,
            }),
          )
          return 'failed'
        }
        return 'sent'
      } catch {
        // Delivery is best effort: the invitation link is still returned to the organizer.
        console.warn(JSON.stringify({ level: 'warn', event: 'invitation_email_unreachable' }))
        return 'failed'
      }
    },
  }
}
