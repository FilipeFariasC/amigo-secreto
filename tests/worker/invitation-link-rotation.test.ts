import { describe, expect, it } from 'vitest'

import type { InvitationLinkResponse, InvitationPreview } from '../../shared/types'
import { testEnv } from './setup'
import {
  createEvent,
  createInvite,
  expireDeadline,
  failure,
  getJson,
  joinEvent,
  signIn,
} from './helpers'

const rotatePath = (eventId: string, invitationId: string): string =>
  `/api/events/${eventId}/invitations/${invitationId}/link`

const rotate = async (
  organizer: { post(path: string, body?: unknown): Promise<Response> },
  eventId: string,
  invitationId: string,
): Promise<InvitationLinkResponse> =>
  getJson<InvitationLinkResponse>(await organizer.post(rotatePath(eventId, invitationId), {}))

describe('invitation link rotation', () => {
  it('issues a fresh working link and invalidates the previous token', async () => {
    const organizer = await signIn('rotate-organizer@example.com', 'Rotate Organizer')
    const invitee = await signIn('rotate-invitee@example.com', 'Rotate Invitee')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    const rotated = await rotate(organizer, event.id, invitation.invitation.id)
    expect(rotated.token).not.toBe(invitation.token)
    expect(rotated.url).toContain(rotated.token)
    expect(rotated.invitation.id).toBe(invitation.invitation.id)
    expect(rotated.invitation.status).toBe('pending')

    await failure(
      await invitee.get(`/api/invitations/${invitation.token}`),
      404,
      'invitation_not_found',
    )
    const preview = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${rotated.token}`),
    )
    expect(preview.status).toBe('open')
  })

  it('rotates an open link in place without freeing the open slot', async () => {
    const organizer = await signIn('rotate-open@example.com', 'Rotate Open')
    const event = await createEvent(organizer)
    const open = await createInvite(organizer, event.id, '', 'open')

    const rotated = await rotate(organizer, event.id, open.invitation.id)
    expect(rotated.invitation.kind).toBe('open')
    expect(rotated.token).not.toBe(open.token)

    await failure(
      await organizer.post(`/api/events/${event.id}/invitations`, { kind: 'open' }),
      409,
      'open_invitation_exists',
    )
  })

  it('rotates a link whose email was rejected without sending email', async () => {
    const organizer = await signIn('rotate-failed@example.com', 'Rotate Failed')
    const event = await createEvent(organizer)
    const originalBinding = testEnv.EMAIL
    const originalSender = testEnv.EMAIL_FROM
    try {
      testEnv.EMAIL = {
        async sendEmail() {
          return {
            sendId: null,
            status: 'FAILED' as const,
            broker: null,
            errorCode: 'PROVIDER_UNAVAILABLE' as const,
            requestId: 'request-1',
            duplicate: false,
          }
        },
      }
      // The transport requires both the binding and a sender; without the
      // sender the invitation is recorded as disabled instead of failed.
      testEnv.EMAIL_FROM = 'noreply@example.com'
      const invitation = await createInvite(organizer, event.id, 'failed@example.com')
      expect(invitation.emailDelivery).toBe('failed')

      // No transport is consulted: rotation only issues a new link.
      testEnv.EMAIL = undefined
      const rotated = await rotate(organizer, event.id, invitation.invitation.id)
      expect(rotated.token).not.toBe(invitation.token)
      expect(rotated.invitation.emailDelivery).toBe('failed')
      expect(rotated.invitation.emailResendAvailableAt).toBeNull()
    } finally {
      testEnv.EMAIL = originalBinding
      testEnv.EMAIL_FROM = originalSender
    }
  })

  it('rejects rotation for consumed or revoked invitations', async () => {
    const organizer = await signIn('rotate-invalid@example.com', 'Rotate Invalid')
    const invitee = await signIn('rotate-guest@example.com', 'Rotate Guest')
    const event = await createEvent(organizer)

    const revoked = await createInvite(organizer, event.id)
    await organizer.delete(`/api/events/${event.id}/invitations/${revoked.invitation.id}`)
    await failure(
      await organizer.post(rotatePath(event.id, revoked.invitation.id), {}),
      409,
      'invitation_not_available',
    )

    const consumed = await createInvite(organizer, event.id)
    await invitee.post(`/api/invitations/${consumed.token}/accept`, {})
    await failure(
      await organizer.post(rotatePath(event.id, consumed.invitation.id), {}),
      409,
      'invitation_not_available',
    )
  })

  it('rejects rotation after the invitation expired or the event closed', async () => {
    const organizer = await signIn('rotate-expired@example.com', 'Rotate Expired')
    const event = await createEvent(organizer)

    const expired = await createInvite(organizer, event.id)
    await testEnv.DB.prepare('UPDATE invitations SET expires_at = ? WHERE id = ?')
      .bind(new Date(Date.now() - 60_000).toISOString(), expired.invitation.id)
      .run()
    await failure(
      await organizer.post(rotatePath(event.id, expired.invitation.id), {}),
      410,
      'invitation_expired',
    )

    const beforeDeadline = await createInvite(organizer, event.id)
    await expireDeadline(event.id)
    await failure(
      await organizer.post(rotatePath(event.id, beforeDeadline.invitation.id), {}),
      409,
      'invitations_closed',
    )
  })

  it('rejects rotation when the event is no longer collecting', async () => {
    const organizer = await signIn('rotate-closed@example.com', 'Rotate Closed')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    await testEnv.DB.prepare("UPDATE events SET status = 'drawing' WHERE id = ?")
      .bind(event.id)
      .run()
    await failure(
      await organizer.post(rotatePath(event.id, invitation.invitation.id), {}),
      409,
      'invitations_closed',
    )
  })

  it('requires the organizer and a known invitation', async () => {
    const organizer = await signIn('rotate-owner@example.com', 'Rotate Owner')
    const member = await signIn('rotate-member@example.com', 'Rotate Member')
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, member)
    const invitation = await createInvite(organizer, event.id)

    await failure(
      await member.post(rotatePath(event.id, invitation.invitation.id), {}),
      403,
      'organizer_only',
    )
    await failure(
      await organizer.post(rotatePath(event.id, '00000000-0000-4000-8000-000000000000'), {}),
      404,
      'invitation_not_found',
    )
    await failure(
      await organizer.post(
        rotatePath('00000000-0000-4000-8000-000000000000', invitation.invitation.id),
        {},
      ),
      404,
      'event_not_found',
    )
  })
})
