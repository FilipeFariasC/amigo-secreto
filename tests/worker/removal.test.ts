import { describe, expect, it } from 'vitest'

import type { EventDetail, InvitationPreview } from '../../shared/types'
import { createEvent, createInvite, failure, getJson, joinEvent, signIn } from './helpers'

describe('removed participants', () => {
  it('can rejoin only through a new invitation created by the organizer', async () => {
    const organizer = await signIn(
      `rejoin-organizer-${crypto.randomUUID()}@example.com`,
      'Rejoin Organizer',
    )
    const participant = await signIn(
      `rejoin-participant-${crypto.randomUUID()}@example.com`,
      'Rejoin Participant',
    )

    const event = await createEvent(organizer)
    const joined = await joinEvent(organizer, event.id, participant)

    expect(
      (await organizer.delete(`/api/events/${event.id}/participants/${joined.participantId}`))
        .status,
    ).toBe(204)

    await failure(await participant.get(`/api/events/${event.id}`), 404, 'event_not_found')

    const freshInvite = await createInvite(organizer, event.id)
    const preview = await getJson<InvitationPreview>(
      await participant.get(`/api/invitations/${freshInvite.token}`),
    )
    expect(preview.status).toBe('removed')

    const accepted = await participant.post(`/api/invitations/${freshInvite.token}/accept`)
    expect(accepted.status).toBe(200)

    const detail = await getJson<{ event: EventDetail }>(
      await participant.get(`/api/events/${event.id}`),
    )
    expect(detail.event.participants).toHaveLength(2)
    expect(detail.event.role).toBe('participant')
  })

  it('does not treat a removed member as accepted through an old consumed link', async () => {
    const organizer = await signIn(
      `removed-old-organizer-${crypto.randomUUID()}@example.com`,
      'Removed Old Organizer',
    )
    const participant = await signIn(
      `removed-old-participant-${crypto.randomUUID()}@example.com`,
      'Removed Old Participant',
    )

    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)
    const accepted = await participant.post(`/api/invitations/${invitation.token}/accept`)
    expect(accepted.status).toBe(200)
    const joined = (await accepted.json()) as { participantId: string }

    expect(
      (await organizer.delete(`/api/events/${event.id}/participants/${joined.participantId}`))
        .status,
    ).toBe(204)

    await failure(
      await participant.post(`/api/invitations/${invitation.token}/accept`),
      409,
      'invitation_consumed',
    )
  })
})
