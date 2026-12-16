import { describe, expect, it } from 'vitest'

import type { InvitationPreview } from '../../shared/types'
import { testEnv } from './setup'
import { createEvent, createInvite, expireDeadline, failure, getJson, signIn } from './helpers'

const participantCount = async (eventId: string): Promise<number> => {
  const row = await testEnv.DB.prepare(
    "SELECT COUNT(*) AS count FROM participants WHERE event_id = ? AND status = 'accepted'",
  )
    .bind(eventId)
    .first<{ count: number }>()
  return row?.count ?? 0
}

describe('open invitation links', () => {
  it('can be reused by different users without being consumed', async () => {
    const organizer = await signIn('open-organizer@example.com', 'Open Organizer')
    const first = await signIn('open-first@example.com', 'Open First')
    const second = await signIn('open-second@example.com', 'Open Second')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id, '', 'open')

    expect(invitation.invitation.kind).toBe('open')
    expect(invitation.emailDelivery).toBe('not_requested')

    expect(
      (await getJson<InvitationPreview>(await first.get(`/api/invitations/${invitation.token}`)))
        .status,
    ).toBe('open')
    expect((await first.post(`/api/invitations/${invitation.token}/accept`, {})).status).toBe(200)
    expect(
      (await getJson<InvitationPreview>(await second.get(`/api/invitations/${invitation.token}`)))
        .status,
    ).toBe('open')
    expect((await second.post(`/api/invitations/${invitation.token}/accept`, {})).status).toBe(200)

    const repeated = await first.post(`/api/invitations/${invitation.token}/accept`, {})
    expect(repeated.status).toBe(200)
    expect(((await repeated.json()) as { alreadyParticipant: boolean }).alreadyParticipant).toBe(
      true,
    )

    const row = await testEnv.DB.prepare('SELECT consumed_at FROM invitations WHERE id = ?')
      .bind(invitation.invitation.id)
      .first<{ consumed_at: string | null }>()
    expect(row?.consumed_at).toBeNull()
    expect(await participantCount(event.id)).toBe(3)
  })

  it('allows only one active open link per event', async () => {
    const organizer = await signIn('open-single@example.com', 'Open Single')
    const event = await createEvent(organizer)
    const first = await createInvite(organizer, event.id, '', 'open')
    expect(first.invitation.kind).toBe('open')

    const duplicate = await organizer.post(`/api/events/${event.id}/invitations`, {
      email: '',
      kind: 'open',
    })
    await failure(duplicate, 409, 'open_invitation_exists')

    await organizer.delete(`/api/events/${event.id}/invitations/${first.invitation.id}`)

    const replacement = await createInvite(organizer, event.id, '', 'open')
    expect(replacement.invitation.kind).toBe('open')
  })

  it('blocks removed members on an open link but lets a personal invite reinstate them', async () => {
    const organizer = await signIn('open-removal-org@example.com', 'Open Removal Organizer')
    const invitee = await signIn('open-removal-user@example.com', 'Open Removal User')
    const event = await createEvent(organizer)
    const open = await createInvite(organizer, event.id, '', 'open')
    const accepted = await invitee.post(`/api/invitations/${open.token}/accept`, {})
    const { participantId } = (await accepted.json()) as { participantId: string }

    expect(
      (await organizer.delete(`/api/events/${event.id}/participants/${participantId}`)).status,
    ).toBe(204)

    const blockedPreview = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${open.token}`),
    )
    expect(blockedPreview.status).toBe('closed')
    await failure(
      await invitee.post(`/api/invitations/${open.token}/accept`, {}),
      409,
      'removed_from_event',
    )

    const personal = await createInvite(organizer, event.id)
    const reinstated = await invitee.post(`/api/invitations/${personal.token}/accept`, {})
    expect(reinstated.status).toBe(200)
    expect(((await reinstated.json()) as { alreadyParticipant: boolean }).alreadyParticipant).toBe(
      false,
    )
    expect(await participantCount(event.id)).toBe(2)
  })

  it('expires at the invitation deadline like personal links', async () => {
    const organizer = await signIn('open-expiry@example.com', 'Open Expiry')
    const invitee = await signIn('open-expiry-user@example.com', 'Open Expiry User')
    const event = await createEvent(organizer)
    const open = await createInvite(organizer, event.id, '', 'open')

    await expireDeadline(event.id)

    const preview = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${open.token}`),
    )
    expect(preview.status).toBe('expired')
    await failure(
      await invitee.post(`/api/invitations/${open.token}/accept`, {}),
      410,
      'invitation_expired',
    )
  })

  it('rejects an email on an open link', async () => {
    const organizer = await signIn('open-email@example.com', 'Open Email')
    const event = await createEvent(organizer)
    const response = await organizer.post(`/api/events/${event.id}/invitations`, {
      email: 'friend@example.com',
      kind: 'open',
    })
    await failure(response, 400, 'open_invitation_email_not_allowed')
  })
})
