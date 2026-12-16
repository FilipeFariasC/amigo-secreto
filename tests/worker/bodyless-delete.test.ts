import { describe, expect, it } from 'vitest'

import { testEnv } from './setup'
import { createEvent, createInvite, failure, fetchApp, joinEvent, ORIGIN, signIn } from './helpers'

const bodylessDelete = (
  path: string,
  cookie: string,
  options: { includeContentType?: boolean } = {},
): Promise<Response> =>
  fetchApp(path, {
    method: 'DELETE',
    headers: {
      cookie,
      origin: ORIGIN,
      ...(options.includeContentType === false ? {} : { 'content-type': 'application/json' }),
    },
  })

describe('bodyless DELETE mutations', () => {
  it('allows the organizer to revoke an invitation when JSON content type is sent', async () => {
    const organizer = await signIn(
      `delete-header-organizer-${crypto.randomUUID()}@example.com`,
      'Delete Header Organizer',
    )
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    const response = await bodylessDelete(
      `/api/events/${event.id}/invitations/${invitation.invitation.id}`,
      organizer.cookie,
    )
    expect(response.status).toBe(204)

    const row = await testEnv.DB.prepare('SELECT revoked_at FROM invitations WHERE id = ?')
      .bind(invitation.invitation.id)
      .first<{ revoked_at: string | null }>()
    expect(row?.revoked_at).toBeTruthy()
  })

  it('allows the organizer to remove a participant when JSON content type is sent', async () => {
    const organizer = await signIn(
      `delete-header-removal-organizer-${crypto.randomUUID()}@example.com`,
      'Delete Header Removal Organizer',
    )
    const participant = await signIn(
      `delete-header-removal-participant-${crypto.randomUUID()}@example.com`,
      'Delete Header Removal Participant',
    )
    const event = await createEvent(organizer)
    const joined = await joinEvent(organizer, event.id, participant)

    const response = await bodylessDelete(
      `/api/events/${event.id}/participants/${joined.participantId}`,
      organizer.cookie,
    )
    expect(response.status).toBe(204)
  })

  it('still rejects a bodyless DELETE without JSON content type', async () => {
    const organizer = await signIn(
      `delete-no-header-organizer-${crypto.randomUUID()}@example.com`,
      'Delete No Header Organizer',
    )
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    const response = await bodylessDelete(
      `/api/events/${event.id}/invitations/${invitation.invitation.id}`,
      organizer.cookie,
      { includeContentType: false },
    )
    await failure(response, 403, 'unsupported_media_type')

    const row = await testEnv.DB.prepare('SELECT revoked_at FROM invitations WHERE id = ?')
      .bind(invitation.invitation.id)
      .first<{ revoked_at: string | null }>()
    expect(row?.revoked_at).toBeNull()
  })
})
