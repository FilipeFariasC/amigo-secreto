import { describe, expect, it } from 'vitest'

import type { EventDetail, EventSummary, InvitationPreview } from '../../shared/types'
import { reconcileCancelledEventInvitations } from '../../worker/events/cancellation'
import type { Env } from '../../worker/env'
import { testEnv } from './setup'
import {
  createEvent,
  createInvite,
  failure,
  getJson,
  joinEvent,
  signIn,
  type TestClient,
} from './helpers'

interface InvitationRowState {
  id: string
  consumed_at: string | null
  revoked_at: string | null
  revoke_reason: string | null
}

const invitationRows = async (eventId: string): Promise<InvitationRowState[]> => {
  const result = await testEnv.DB.prepare(
    `SELECT id, consumed_at, revoked_at, revoke_reason
       FROM invitations WHERE event_id = ? ORDER BY created_at`,
  )
    .bind(eventId)
    .all<InvitationRowState>()
  return result.results
}

const cancel = async (client: TestClient, eventId: string): Promise<EventDetail> => {
  const response = await client.post(`/api/events/${eventId}/cancel`, {})
  expect(response.status).toBe(200)
  const payload = (await response.json()) as { event: EventDetail }
  return payload.event
}

describe('event cancellation', () => {
  it('cancels for the organizer, revokes active invitations, and keeps consumed ones', async () => {
    const organizer = await signIn('cancel-organizer@example.com', 'Cancel Organizer')
    const participant = await signIn('cancel-participant@example.com', 'Cancel Participant')
    const event = await createEvent(organizer)
    const personal = await createInvite(organizer, event.id)
    const open = await createInvite(organizer, event.id, '', 'open')
    await joinEvent(organizer, event.id, participant)

    const cancelled = await cancel(organizer, event.id)
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.permissions.canCancel).toBe(false)
    expect(cancelled.permissions.canInvite).toBe(false)
    expect(cancelled.permissions.canDraw).toBe(false)
    expect(cancelled.permissions.canChangeSettings).toBe(false)
    expect(cancelled.permissions.canRemoveParticipants).toBe(false)

    const rows = await invitationRows(event.id)
    const byId = new Map(rows.map((row) => [row.id, row]))
    expect(byId.get(personal.invitation.id)?.revoke_reason).toBe('event_cancelled')
    expect(byId.get(personal.invitation.id)?.revoked_at).toBeTruthy()
    expect(byId.get(open.invitation.id)?.revoke_reason).toBe('event_cancelled')

    const consumed = rows.filter((row) => row.consumed_at !== null)
    expect(consumed).toHaveLength(1)
    expect(consumed[0]?.revoked_at).toBeNull()

    const detail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(detail.event.status).toBe('cancelled')
  })

  it('is idempotent', async () => {
    const organizer = await signIn('cancel-twice@example.com', 'Cancel Twice')
    const event = await createEvent(organizer)

    await cancel(organizer, event.id)
    const second = await cancel(organizer, event.id)

    expect(second.status).toBe('cancelled')
    const row = await testEnv.DB.prepare('SELECT cancelled_at FROM events WHERE id = ?')
      .bind(event.id)
      .first<{ cancelled_at: string }>()
    expect(row?.cancelled_at).toBeTruthy()
  })

  it('is organizer-only and hides the event from outsiders', async () => {
    const organizer = await signIn('cancel-auth-organizer@example.com', 'Auth Organizer')
    const participant = await signIn('cancel-auth-participant@example.com', 'Auth Participant')
    const outsider = await signIn('cancel-auth-outsider@example.com', 'Auth Outsider')
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, participant)

    await failure(
      await participant.post(`/api/events/${event.id}/cancel`, {}),
      403,
      'organizer_only',
    )
    await failure(await outsider.post(`/api/events/${event.id}/cancel`, {}), 404, 'event_not_found')

    const detail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(detail.event.status).toBe('collecting')
  })

  it('keeps read-only access for accepted participants', async () => {
    const organizer = await signIn('cancel-read-organizer@example.com', 'Read Organizer')
    const participant = await signIn('cancel-read-participant@example.com', 'Read Participant')
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, participant)
    await cancel(organizer, event.id)

    const response = await participant.get(`/api/events/${event.id}`)
    expect(response.status).toBe(200)
    const detail = (await response.json()) as { event: EventDetail }
    expect(detail.event.status).toBe('cancelled')
    expect(detail.event.role).toBe('participant')
    expect(detail.event.permissions.canChangeSettings).toBe(false)
  })

  it('blocks every event mutation after cancellation', async () => {
    const organizer = await signIn('cancel-lock-organizer@example.com', 'Lock Organizer')
    const guestOne = await signIn('cancel-lock-guest1@example.com', 'Lock Guest One')
    const guestTwo = await signIn('cancel-lock-guest2@example.com', 'Lock Guest Two')
    const event = await createEvent(organizer)
    const joined = await joinEvent(organizer, event.id, guestOne)
    await joinEvent(organizer, event.id, guestTwo)
    const invitation = await createInvite(organizer, event.id)
    await cancel(organizer, event.id)

    await failure(
      await organizer.patch(`/api/events/${event.id}/settings`, { revealToOrganizer: true }),
      409,
      'event_cancelled',
    )
    await failure(
      await organizer.put(`/api/events/${event.id}/wishlist`, { content: 'Livro' }),
      409,
      'event_cancelled',
    )
    await failure(
      await organizer.post(`/api/events/${event.id}/invitations`, { email: '' }),
      409,
      'event_cancelled',
    )
    await failure(
      await organizer.post(
        `/api/events/${event.id}/invitations/${invitation.invitation.id}/link`,
        {},
      ),
      409,
      'event_cancelled',
    )
    await failure(
      await organizer.delete(`/api/events/${event.id}/participants/${joined.participantId}`),
      409,
      'event_cancelled',
    )
    await failure(await organizer.post(`/api/events/${event.id}/draw`, {}), 409, 'event_cancelled')
  })

  it('previews and accepts cancellation-specific link states', async () => {
    const organizer = await signIn('cancel-link-organizer@example.com', 'Link Organizer')
    const invitee = await signIn('cancel-link-invitee@example.com', 'Link Invitee')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)
    await cancel(organizer, event.id)

    // The invitation is revoked by cancellation, but cancellation wins.
    const preview = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${invitation.token}`),
    )
    expect(preview.status).toBe('cancelled')
    expect(preview.eventStatus).toBe('cancelled')

    await failure(
      await invitee.post(`/api/invitations/${invitation.token}/accept`, {}),
      410,
      'event_cancelled',
    )

    const detail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(detail.event.participants).toHaveLength(1)
  })

  it('lists cancelled events with the cancelled status', async () => {
    const organizer = await signIn('cancel-list@example.com', 'Cancel List')
    const event = await createEvent(organizer)
    await cancel(organizer, event.id)

    const list = await getJson<{ events: EventSummary[] }>(await organizer.get('/api/events'))
    const summary = list.events.find((item) => item.id === event.id)
    expect(summary?.status).toBe('cancelled')
  })

  it('reconciles invitations left active after a cancellation', async () => {
    const organizer = await signIn('cancel-reconcile@example.com', 'Cancel Reconcile')
    const event = await createEvent(organizer)
    await cancel(organizer, event.id)

    // Simulate an invitation created in the cancellation race or a failed
    // immediate revocation: insert an active row directly.
    await testEnv.DB.prepare(
      `INSERT INTO invitations
         (id, event_id, token_hash, kind, created_by, created_at, expires_at,
          email_status, email_idempotency_key)
       VALUES ('leftover-invitation', ?, 'leftover-token-hash', 'personal', ?, ?, ?,
               'not_requested', 'invitation:leftover')`,
    )
      .bind(
        event.id,
        organizer.user.id,
        new Date().toISOString(),
        new Date(Date.now() + 86_400_000).toISOString(),
      )
      .run()

    const env = { DB: testEnv.DB } as Env
    expect(await reconcileCancelledEventInvitations(env, new Date())).toBe(1)

    const row = await testEnv.DB.prepare(
      'SELECT revoked_at, revoke_reason FROM invitations WHERE id = ?',
    )
      .bind('leftover-invitation')
      .first<{ revoked_at: string | null; revoke_reason: string | null }>()
    expect(row?.revoked_at).toBeTruthy()
    expect(row?.revoke_reason).toBe('event_cancelled')

    // Idempotent: nothing left to revoke.
    expect(await reconcileCancelledEventInvitations(env, new Date())).toBe(0)
  })
})
