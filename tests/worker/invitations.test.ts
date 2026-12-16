import { describe, expect, it } from 'vitest'

import type { CreateInvitationResponse, EventDetail, InvitationPreview } from '../../shared/types'
import { sha256Hex } from '../../worker/domain/tokens'
import { testEnv } from './setup'
import {
  anonymous,
  createEvent,
  createInvite,
  expireDeadline,
  failure,
  getJson,
  joinEvent,
  signIn,
} from './helpers'

describe('invitation links', () => {
  it('returns the raw token once and stores only its hash', async () => {
    const organizer = await signIn('invite-hash@example.com', 'Invite Hash')
    const event = await createEvent(organizer)

    const invitation = await createInvite(organizer, event.id, 'friend@example.com')
    expect(invitation.token.length).toBeGreaterThan(20)
    expect(invitation.url).toContain(`/invite/${invitation.token}`)
    expect(invitation.emailDelivery).toBe('disabled')

    const row = await testEnv.DB.prepare(
      'SELECT token_hash, email, email_status FROM invitations WHERE id = ?',
    )
      .bind(invitation.invitation.id)
      .first<{ token_hash: string; email: string; email_status: string }>()

    expect(row?.token_hash).toBe(await sha256Hex(invitation.token))
    expect(row?.token_hash).not.toBe(invitation.token)
    expect(row?.email).toBe('friend@example.com')
    expect(row?.email_status).toBe('disabled')

    const linkOnly = await createInvite(organizer, event.id)
    expect(linkOnly.emailDelivery).toBe('not_requested')
  })

  it('records sent or failed based on the FMail outcome', async () => {
    const organizer = await signIn('invite-outcome@example.com', 'Invite Outcome')
    const event = await createEvent(organizer)
    const originalEmail = testEnv.EMAIL
    const originalSender = testEnv.EMAIL_FROM
    const withStatus = (status: 'SENT' | 'FAILED') => ({
      async sendEmail() {
        return {
          sendId: status === 'SENT' ? 'send-1' : null,
          status,
          broker: null,
          ...(status === 'SENT' ? {} : { errorCode: 'PROVIDER_UNAVAILABLE' as const }),
          requestId: 'request-1',
          duplicate: false,
        }
      },
    })

    try {
      testEnv.EMAIL = withStatus('SENT')
      testEnv.EMAIL_FROM = 'noreply@example.com'
      expect((await createInvite(organizer, event.id, 'sent@example.com')).emailDelivery).toBe(
        'sent',
      )

      testEnv.EMAIL = withStatus('FAILED')
      expect((await createInvite(organizer, event.id, 'failed@example.com')).emailDelivery).toBe(
        'failed',
      )
    } finally {
      testEnv.EMAIL = originalEmail
      testEnv.EMAIL_FROM = originalSender
    }
  })

  it('requires authentication to preview or accept', async () => {
    const organizer = await signIn('anon-organizer@example.com', 'Anon Organizer')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    await failure(
      await anonymous.get(`/api/invitations/${invitation.token}`),
      401,
      'unauthenticated',
    )
    await failure(
      await anonymous.post(`/api/invitations/${invitation.token}/accept`),
      401,
      'unauthenticated',
    )
  })

  it('previews and accepts an invitation exactly once', async () => {
    const organizer = await signIn('accept-organizer@example.com', 'Accept Organizer')
    const invitee = await signIn('accept-invitee@example.com', 'Accept Invitee')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    const preview = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${invitation.token}`),
    )
    expect(preview.status).toBe('open')
    expect(preview.eventTitle).toBe(event.title)

    const accepted = await invitee.post(`/api/invitations/${invitation.token}/accept`)
    expect(accepted.status).toBe(200)
    const payload = (await accepted.json()) as {
      participantId: string
      alreadyParticipant: boolean
    }
    expect(payload.alreadyParticipant).toBe(false)

    const detail = await getJson<{ event: EventDetail }>(
      await invitee.get(`/api/events/${event.id}`),
    )
    expect(detail.event.role).toBe('participant')

    const second = await invitee.post(`/api/invitations/${invitation.token}/accept`)
    await failure(second, 409, 'already_participant')
  })

  it('does not consume the invitation on preview', async () => {
    const organizer = await signIn('preview-organizer@example.com', 'Preview Organizer')
    const invitee = await signIn('preview-invitee@example.com', 'Preview Invitee')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    await invitee.get(`/api/invitations/${invitation.token}`)
    await invitee.get(`/api/invitations/${invitation.token}`)

    const row = await testEnv.DB.prepare('SELECT consumed_at FROM invitations WHERE id = ?')
      .bind(invitation.invitation.id)
      .first<{ consumed_at: string | null }>()
    expect(row?.consumed_at).toBeNull()

    expect((await invitee.post(`/api/invitations/${invitation.token}/accept`)).status).toBe(200)
  })

  it('expires the link and alerts when an existing member opens it', async () => {
    const organizer = await signIn('member-organizer@example.com', 'Member Organizer')
    const invitee = await signIn('member-invitee@example.com', 'Member Invitee')
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, invitee)

    const secondInvite = await createInvite(organizer, event.id)
    const preview = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${secondInvite.token}`),
    )
    expect(preview.status).toBe('already_participant')

    const row = await testEnv.DB.prepare(
      'SELECT revoked_at, revoke_reason FROM invitations WHERE id = ?',
    )
      .bind(secondInvite.invitation.id)
      .first<{ revoked_at: string | null; revoke_reason: string | null }>()
    expect(row?.revoked_at).toBeTruthy()
    expect(row?.revoke_reason).toBe('already_member')

    await failure(
      await invitee.post(`/api/invitations/${secondInvite.token}/accept`),
      409,
      'already_participant',
    )
  })

  it('blocks a different user from using a consumed invitation', async () => {
    const organizer = await signIn('oneuse-organizer@example.com', 'One Use Organizer')
    const first = await signIn('oneuse-first@example.com', 'First Invitee')
    const second = await signIn('oneuse-second@example.com', 'Second Invitee')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    expect((await first.post(`/api/invitations/${invitation.token}/accept`)).status).toBe(200)

    await failure(
      await second.post(`/api/invitations/${invitation.token}/accept`),
      409,
      'invitation_consumed',
    )
  })

  it('rejects acceptance after the deadline', async () => {
    const organizer = await signIn('late-organizer@example.com', 'Late Organizer')
    const invitee = await signIn('late-invitee@example.com', 'Late Invitee')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)
    await expireDeadline(event.id)

    await failure(
      await invitee.post(`/api/invitations/${invitation.token}/accept`),
      410,
      'invitation_expired',
    )
  })

  it('rejects a revoked invitation', async () => {
    const organizer = await signIn('revoke-organizer@example.com', 'Revoke Organizer')
    const invitee = await signIn('revoke-invitee@example.com', 'Revoke Invitee')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    expect(
      (await organizer.delete(`/api/events/${event.id}/invitations/${invitation.invitation.id}`))
        .status,
    ).toBe(204)

    const preview = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${invitation.token}`),
    )
    expect(preview.status).toBe('revoked')

    await failure(
      await invitee.post(`/api/invitations/${invitation.token}/accept`),
      410,
      'invitation_revoked',
    )
  })

  it('closes invitations once the deadline has passed', async () => {
    const organizer = await signIn('closed-organizer@example.com', 'Closed Organizer')
    const event = await createEvent(organizer)
    await expireDeadline(event.id)

    const response = await organizer.post(`/api/events/${event.id}/invitations`, { email: '' })
    await failure(response, 409, 'invitations_closed')
  })

  it('never leaks another event invitation through the organizer list', async () => {
    const organizer = await signIn('foreign-organizer@example.com', 'Foreign Organizer')
    const other = await signIn('other-organizer@example.com', 'Other Organizer')
    const event = await createEvent(organizer)
    const otherEvent = await createEvent(other, { title: 'Other event' })

    const otherInvitation = await createInvite(other, otherEvent.id)

    const response = await organizer.delete(
      `/api/events/${event.id}/invitations/${otherInvitation.invitation.id}`,
    )
    await failure(response, 404, 'invitation_not_found')
  })

  it('returns a typed invitation record from the organizer list', async () => {
    const organizer = await signIn('list-invites@example.com', 'List Invites')
    const event = await createEvent(organizer)
    const created = await createInvite(organizer, event.id)

    const response = await organizer.get(`/api/events/${event.id}/invitations`)
    expect(response.status).toBe(200)
    const payload = (await response.json()) as {
      invitations: CreateInvitationResponse['invitation'][]
    }
    expect(payload.invitations.map((item) => item.id)).toContain(created.invitation.id)
    expect(payload.invitations[0]?.status).toBe('pending')
  })
})
