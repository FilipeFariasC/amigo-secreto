import { describe, expect, it } from 'vitest'

import type { EventDetail } from '../../shared/types'
import { testEnv } from './setup'
import {
  createEvent,
  createInvite,
  expireDeadline,
  failure,
  getJson,
  joinEvent,
  signIn,
  type TestClient,
} from './helpers'

interface Fixture {
  organizer: TestClient
  first: TestClient
  second: TestClient
  event: EventDetail
}

const setupThree = async (
  options: { reveal?: boolean; withSecond?: boolean } = {},
): Promise<Fixture> => {
  const suffix = crypto.randomUUID()
  const organizer = await signIn(`draw-organizer-${suffix}@example.com`, 'Draw Organizer')
  const first = await signIn(`draw-first-${suffix}@example.com`, 'First Guest')
  const second = await signIn(`draw-second-${suffix}@example.com`, 'Second Guest')

  const event = await createEvent(organizer, { revealToOrganizer: options.reveal ?? false })
  await joinEvent(organizer, event.id, first)
  if (options.withSecond !== false) await joinEvent(organizer, event.id, second)

  return { organizer, first, second, event }
}

const assignmentsFor = async (eventId: string) => {
  const result = await testEnv.DB.prepare(
    `SELECT giver_participant_id AS giver, receiver_participant_id AS receiver
     FROM assignments WHERE event_id = ?`,
  )
    .bind(eventId)
    .all<{ giver: string; receiver: string }>()
  return result.results
}

describe('draw eligibility', () => {
  it('draws before the deadline and revokes unused invitations', async () => {
    const fixture = await setupThree()
    const pending = await createInvite(fixture.organizer, fixture.event.id)

    const before = await getJson<{ event: EventDetail }>(
      await fixture.organizer.get(`/api/events/${fixture.event.id}`),
    )
    expect(before.event.drawReadiness.deadlinePassed).toBe(false)
    expect(before.event.drawReadiness.blockedReason).toBeNull()
    expect(before.event.permissions.canDraw).toBe(true)

    const response = await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`)
    expect(response.status).toBe(201)
    expect(await assignmentsFor(fixture.event.id)).toHaveLength(3)

    const invitation = await testEnv.DB.prepare(
      'SELECT revoked_at, revoke_reason FROM invitations WHERE id = ?',
    )
      .bind(pending.invitation.id)
      .first<{ revoked_at: string | null; revoke_reason: string | null }>()
    expect(invitation?.revoked_at).toBeTruthy()
    expect(invitation?.revoke_reason).toBe('event_drawn')

    const lateGuest = await signIn(`draw-late-${crypto.randomUUID()}@example.com`, 'Late Guest')
    const late = await lateGuest.post(`/api/invitations/${pending.token}/accept`, {})
    await failure(late, 410, 'invitation_revoked')
  })

  it('blocks drawing with fewer than three accepted participants', async () => {
    const fixture = await setupThree({ withSecond: false })
    await expireDeadline(fixture.event.id)

    const response = await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`)
    await failure(response, 409, 'not_enough_participants')
  })

  it('forbids participants from drawing', async () => {
    const fixture = await setupThree()
    await expireDeadline(fixture.event.id)

    const response = await fixture.first.post(`/api/events/${fixture.event.id}/draw`)
    await failure(response, 403, 'organizer_only')
  })
})

describe('draw execution', () => {
  it('creates a complete derangement exactly once', async () => {
    const fixture = await setupThree()
    await expireDeadline(fixture.event.id)

    const response = await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`)
    expect(response.status).toBe(201)
    const payload = (await response.json()) as { draw: { participantCount: number } }
    expect(payload.draw.participantCount).toBe(3)

    const assignments = await assignmentsFor(fixture.event.id)
    expect(assignments).toHaveLength(3)
    expect(new Set(assignments.map((item) => item.giver)).size).toBe(3)
    expect(new Set(assignments.map((item) => item.receiver)).size).toBe(3)
    for (const assignment of assignments) expect(assignment.giver).not.toBe(assignment.receiver)

    const detail = await getJson<{ event: EventDetail }>(
      await fixture.organizer.get(`/api/events/${fixture.event.id}`),
    )
    expect(detail.event.status).toBe('drawn')
    expect(detail.event.draw?.participantCount).toBe(3)

    const second = await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`)
    await failure(second, 409, 'draw_already_completed')
  })

  it('is idempotent under two concurrent draw requests', async () => {
    const fixture = await setupThree()
    await expireDeadline(fixture.event.id)

    const [left, right] = await Promise.all([
      fixture.organizer.post(`/api/events/${fixture.event.id}/draw`),
      fixture.organizer.post(`/api/events/${fixture.event.id}/draw`),
    ])

    expect([left.status, right.status].sort()).toEqual([201, 409])
    const assignments = await assignmentsFor(fixture.event.id)
    expect(assignments).toHaveLength(3)
  })

  it('shows each participant only their own assignment', async () => {
    const fixture = await setupThree()
    await expireDeadline(fixture.event.id)
    expect((await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`)).status).toBe(201)

    const own = await fixture.first.get(`/api/events/${fixture.event.id}/assignment`)
    expect(own.status).toBe(200)
    const payload = (await own.json()) as { assignment: { receiverName: string } }
    expect(payload.assignment.receiverName).not.toBe(fixture.first.user.name)
    expect(payload.assignment.receiverName.length).toBeGreaterThan(0)

    const outsider = await signIn(`draw-outsider-${crypto.randomUUID()}@example.com`, 'Outsider')
    await failure(
      await outsider.get(`/api/events/${fixture.event.id}/assignment`),
      404,
      'event_not_found',
    )
  })

  it('does not expose assignments before the draw', async () => {
    const fixture = await setupThree()

    const own = await fixture.first.get(`/api/events/${fixture.event.id}/assignment`)
    await failure(own, 409, 'draw_not_completed')

    const map = await fixture.organizer.get(`/api/events/${fixture.event.id}/assignments`)
    await failure(map, 409, 'draw_not_completed')
  })

  it('hides the organizer map by default', async () => {
    const fixture = await setupThree()
    await expireDeadline(fixture.event.id)
    expect((await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`)).status).toBe(201)

    const response = await fixture.organizer.get(`/api/events/${fixture.event.id}/assignments`)
    await failure(response, 403, 'organizer_reveal_disabled')

    const detail = await getJson<{ event: EventDetail }>(
      await fixture.organizer.get(`/api/events/${fixture.event.id}`),
    )
    expect(detail.event.assignments).toBeNull()
  })

  it('shows the organizer map when enabled before the draw', async () => {
    const fixture = await setupThree({ reveal: true })
    await expireDeadline(fixture.event.id)
    expect((await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`)).status).toBe(201)

    const response = await fixture.organizer.get(`/api/events/${fixture.event.id}/assignments`)
    expect(response.status).toBe(200)
    const payload = (await response.json()) as { assignments: Array<{ giverName: string }> }
    expect(payload.assignments).toHaveLength(3)
  })

  it('locks settings and participant removal after the draw', async () => {
    const fixture = await setupThree()
    await expireDeadline(fixture.event.id)
    expect((await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`)).status).toBe(201)

    const settings = await fixture.organizer.patch(`/api/events/${fixture.event.id}/settings`, {
      revealToOrganizer: true,
    })
    await failure(settings, 409, 'settings_locked')

    const participantId = (
      await getJson<{ event: EventDetail }>(
        await fixture.organizer.get(`/api/events/${fixture.event.id}`),
      )
    ).event.participants.find((item) => item.role === 'participant')?.id

    const removal = await fixture.organizer.delete(
      `/api/events/${fixture.event.id}/participants/${participantId}`,
    )
    await failure(removal, 409, 'removal_closed')
  })
})
