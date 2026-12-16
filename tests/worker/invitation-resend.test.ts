import { describe, expect, it } from 'vitest'

import type { InvitationPreview, ResendInvitationEmailResponse } from '../../shared/types'
import type { FmailWorkerBinding, SendEmailRequest } from '../../worker/email/fmail-contract'
import { testEnv } from './setup'
import { createEvent, createInvite, failure, getJson, signIn } from './helpers'

const sentResult = () => ({
  sendId: 'send-1',
  status: 'SENT' as const,
  broker: null,
  requestId: 'request-1',
  duplicate: false,
})

const failedResult = () => ({
  sendId: null,
  status: 'FAILED' as const,
  broker: null,
  errorCode: 'PROVIDER_UNAVAILABLE' as const,
  requestId: 'request-1',
  duplicate: false,
})

const withBinding = async (
  binding: FmailWorkerBinding | undefined,
  run: () => Promise<void>,
): Promise<void> => {
  const originalBinding = testEnv.EMAIL
  const originalSender = testEnv.EMAIL_FROM
  try {
    testEnv.EMAIL = binding
    testEnv.EMAIL_FROM = 'noreply@example.com'
    await run()
  } finally {
    testEnv.EMAIL = originalBinding
    testEnv.EMAIL_FROM = originalSender
  }
}

const backdateAttempt = async (invitationId: string, hoursAgo: number): Promise<void> => {
  const past = new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString()
  await testEnv.DB.prepare('UPDATE invitations SET email_last_attempt_at = ? WHERE id = ?')
    .bind(past, invitationId)
    .run()
}

describe('invitation email resend', () => {
  it('enforces a six-hour cooldown and rotates the token on resend', async () => {
    const organizer = await signIn('resend-organizer@example.com', 'Resend Organizer')
    const invitee = await signIn('resend-invitee@example.com', 'Resend Invitee')
    const event = await createEvent(organizer)
    const calls: SendEmailRequest[] = []
    const binding: FmailWorkerBinding = {
      async sendEmail(input) {
        calls.push(input)
        return sentResult()
      },
    }

    await withBinding(binding, async () => {
      const invitation = await createInvite(organizer, event.id, 'friend@example.com')
      expect(invitation.emailDelivery).toBe('sent')
      expect(invitation.invitation.emailResendAvailableAt).toBeTruthy()
      expect(calls).toHaveLength(1)

      const path = `/api/events/${event.id}/invitations/${invitation.invitation.id}/email`
      const tooSoon = await organizer.post(path, {})
      const problem = await failure(tooSoon, 409, 'email_resend_cooldown')
      expect(problem.fields?.resendAvailableAt).toBeTruthy()
      expect(calls).toHaveLength(1)

      await backdateAttempt(invitation.invitation.id, 7)

      const resent = await getJson<ResendInvitationEmailResponse>(await organizer.post(path, {}))
      expect(resent.invitation.emailDelivery).toBe('sent')
      expect(resent.token).not.toBe(invitation.token)
      expect(resent.invitation.emailResendAvailableAt).toBeTruthy()
      expect(calls).toHaveLength(2)
      expect(calls[1]?.idempotencyKey).toBe(`invitation:${invitation.invitation.id}:2`)

      await failure(
        await invitee.get(`/api/invitations/${invitation.token}`),
        404,
        'invitation_not_found',
      )
      expect(
        (await getJson<InvitationPreview>(await invitee.get(`/api/invitations/${resent.token}`)))
          .status,
      ).toBe('open')

      const row = await testEnv.DB.prepare(
        'SELECT email_attempts, email_last_attempt_at FROM invitations WHERE id = ?',
      )
        .bind(invitation.invitation.id)
        .first<{ email_attempts: number; email_last_attempt_at: string }>()
      expect(row?.email_attempts).toBe(2)
      expect(new Date(row?.email_last_attempt_at ?? '').getTime()).toBeGreaterThan(
        Date.now() - 60_000,
      )
    })
  })

  it('allows a failed email to be retried after the cooldown', async () => {
    const organizer = await signIn('resend-failed@example.com', 'Resend Failed')
    const event = await createEvent(organizer)
    const binding: FmailWorkerBinding = {
      async sendEmail() {
        return failedResult()
      },
    }

    await withBinding(binding, async () => {
      const invitation = await createInvite(organizer, event.id, 'failed@example.com')
      expect(invitation.emailDelivery).toBe('failed')

      const path = `/api/events/${event.id}/invitations/${invitation.invitation.id}/email`
      await failure(await organizer.post(path, {}), 409, 'email_resend_cooldown')
      await backdateAttempt(invitation.invitation.id, 6.1)

      const resent = await getJson<ResendInvitationEmailResponse>(await organizer.post(path, {}))
      expect(resent.invitation.emailDelivery).toBe('failed')
      expect(resent.invitation.emailResendAvailableAt).toBeTruthy()
    })
  })

  it('rejects resend without an email, for open links, and after revocation', async () => {
    const organizer = await signIn('resend-invalid@example.com', 'Resend Invalid')
    const event = await createEvent(organizer)

    await withBinding(undefined, async () => {
      const noEmail = await createInvite(organizer, event.id)
      const open = await createInvite(organizer, event.id, '', 'open')
      const noTransport = await createInvite(organizer, event.id, 'disabled@example.com')

      await failure(
        await organizer.post(
          `/api/events/${event.id}/invitations/${noEmail.invitation.id}/email`,
          {},
        ),
        400,
        'email_not_available',
      )
      await failure(
        await organizer.post(`/api/events/${event.id}/invitations/${open.invitation.id}/email`, {}),
        400,
        'email_not_available',
      )
      await failure(
        await organizer.post(
          `/api/events/${event.id}/invitations/${noTransport.invitation.id}/email`,
          {},
        ),
        503,
        'email_not_configured',
      )
    })

    await withBinding(
      {
        async sendEmail() {
          return sentResult()
        },
      },
      async () => {
        const invitation = await createInvite(organizer, event.id, 'revoke@example.com')
        await organizer.delete(`/api/events/${event.id}/invitations/${invitation.invitation.id}`)
        await failure(
          await organizer.post(
            `/api/events/${event.id}/invitations/${invitation.invitation.id}/email`,
            {},
          ),
          409,
          'invitation_not_available',
        )
      },
    )
  })
})
