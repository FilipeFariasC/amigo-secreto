import { describe, expect, it } from 'vitest'

import type {
  AssignmentView,
  EventDetail,
  InvitationPreview,
  MyAssignment,
} from '../../shared/types'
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

const eventPayload = {
  title: 'Gift rules event',
  location: 'The living room',
  timezone: 'UTC',
  startsAtLocal: '2030-12-24T20:00',
  deadlineLocal: '2030-12-20T20:00',
  revealToOrganizer: false,
}

const setupClients = async () => {
  const suffix = crypto.randomUUID()
  const organizer = await signIn(`gifts-organizer-${suffix}@example.com`, 'Gifts Organizer')
  const first = await signIn(`gifts-first-${suffix}@example.com`, 'First Guest')
  const second = await signIn(`gifts-second-${suffix}@example.com`, 'Second Guest')
  const third = await signIn(`gifts-third-${suffix}@example.com`, 'Third Guest')
  return { organizer, first, second, third }
}

const participantWishlist = (event: EventDetail, client: TestClient): string | null =>
  event.participants.find((participant) => participant.userId === client.user.id)?.wishlist ?? null

describe('event budgets', () => {
  it('creates an event with a BRL budget and exposes it to members and invite previews', async () => {
    const { organizer, first } = await setupClients()
    const event = await createEvent(organizer, {
      budget: { minMinor: 5000, maxMinor: 10000 },
    })
    expect(event.budget).toEqual({ currency: 'BRL', minMinor: 5000, maxMinor: 10000 })

    const invitation = await createInvite(organizer, event.id)
    const rawPreview = await first.get(`/api/invitations/${invitation.token}`)
    expect(rawPreview.status).toBe(200)
    const preview = await getJson<InvitationPreview>(rawPreview)
    expect(preview.budget).toEqual({ currency: 'BRL', minMinor: 5000, maxMinor: 10000 })
    expect(Object.keys(preview)).not.toContain('wishlists')
    expect(Object.keys(preview)).not.toContain('participants')

    expect((await first.post(`/api/invitations/${invitation.token}/accept`)).status).toBe(200)
    const detail = await getJson<{ event: EventDetail }>(await first.get(`/api/events/${event.id}`))
    expect(detail.event.budget).toEqual({ currency: 'BRL', minMinor: 5000, maxMinor: 10000 })
  })

  it('rejects malformed, negative, inverted, and oversized budgets', async () => {
    const { organizer } = await setupClients()
    const invalidBudgets = [
      { minMinor: 1000, maxMinor: 500 },
      { minMinor: -1, maxMinor: 500 },
      { minMinor: 0, maxMinor: 0 },
      { minMinor: 0, maxMinor: 1.5 },
      { minMinor: 0, maxMinor: 100_000_000 },
    ]

    for (const budget of invalidBudgets) {
      const response = await organizer.post('/api/events', { ...eventPayload, budget })
      const problem = await failure(response, 400, 'validation_failed')
      expect(problem.fields).toBeTruthy()
    }
  })

  it('lets only the organizer update or clear the budget, preserving other settings', async () => {
    const { organizer, first } = await setupClients()
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, first)

    const forbidden = await first.patch(`/api/events/${event.id}/settings`, {
      budget: { minMinor: 0, maxMinor: 5000 },
    })
    await failure(forbidden, 403, 'organizer_only')

    const set = await organizer.patch(`/api/events/${event.id}/settings`, {
      budget: { minMinor: 2000, maxMinor: 8000 },
    })
    expect(set.status).toBe(200)
    const setEvent = ((await set.json()) as { event: EventDetail }).event
    expect(setEvent.budget).toEqual({ currency: 'BRL', minMinor: 2000, maxMinor: 8000 })
    expect(setEvent.revealToOrganizer).toBe(false)

    const revealOnly = await organizer.patch(`/api/events/${event.id}/settings`, {
      revealToOrganizer: true,
    })
    expect(revealOnly.status).toBe(200)
    const revealEvent = ((await revealOnly.json()) as { event: EventDetail }).event
    expect(revealEvent.budget).toEqual({ currency: 'BRL', minMinor: 2000, maxMinor: 8000 })
    expect(revealEvent.revealToOrganizer).toBe(true)

    const clear = await organizer.patch(`/api/events/${event.id}/settings`, { budget: null })
    expect(clear.status).toBe(200)
    expect(((await clear.json()) as { event: EventDetail }).event.budget).toBeNull()
  })

  it('locks budget changes after the draw', async () => {
    const { organizer, first, second, third } = await setupClients()
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, first)
    await joinEvent(organizer, event.id, second)
    await joinEvent(organizer, event.id, third)
    await expireDeadline(event.id)
    expect((await organizer.post(`/api/events/${event.id}/draw`)).status).toBe(201)

    const locked = await organizer.patch(`/api/events/${event.id}/settings`, {
      budget: { minMinor: 0, maxMinor: 1000 },
    })
    await failure(locked, 409, 'settings_locked')
  })
})

describe('participant wishlists', () => {
  it('stores, updates, and clears only the caller wishlist', async () => {
    const { organizer, first } = await setupClients()
    const event = await createEvent(organizer, { showGroupHints: true })
    await joinEvent(organizer, event.id, first)

    const saved = await first.put(`/api/events/${event.id}/wishlist`, {
      content: '  Livro de receitas  ',
    })
    expect(saved.status).toBe(200)
    const savedEvent = ((await saved.json()) as { event: EventDetail }).event
    expect(participantWishlist(savedEvent, first)).toBe('Livro de receitas')

    const organizerDetail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(participantWishlist(organizerDetail.event, first)).toBe('Livro de receitas')

    expect(
      (
        await organizer.put(`/api/events/${event.id}/wishlist`, {
          content: 'Café especial',
        })
      ).status,
    ).toBe(200)
    const afterBoth = await getJson<{ event: EventDetail }>(
      await first.get(`/api/events/${event.id}`),
    )
    expect(participantWishlist(afterBoth.event, organizer)).toBe('Café especial')
    expect(participantWishlist(afterBoth.event, first)).toBe('Livro de receitas')

    const cleared = await first.put(`/api/events/${event.id}/wishlist`, { content: '   ' })
    expect(cleared.status).toBe(200)
    const clearedEvent = ((await cleared.json()) as { event: EventDetail }).event
    expect(participantWishlist(clearedEvent, first)).toBeNull()
  })

  it('rejects hints longer than 2000 characters', async () => {
    const { organizer, first } = await setupClients()
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, first)

    const response = await first.put(`/api/events/${event.id}/wishlist`, {
      content: 'x'.repeat(2001),
    })
    const problem = await failure(response, 400, 'validation_failed')
    expect(problem.fields?.content).toBeTruthy()
  })

  it('hides wishlists and editing from outsiders and removed participants', async () => {
    const { organizer, first, second } = await setupClients()
    const event = await createEvent(organizer)
    const joined = await joinEvent(organizer, event.id, first)
    expect(
      (await first.put(`/api/events/${event.id}/wishlist`, { content: 'Pista secreta' })).status,
    ).toBe(200)

    await failure(await second.get(`/api/events/${event.id}`), 404, 'event_not_found')
    await failure(
      await second.put(`/api/events/${event.id}/wishlist`, { content: 'Tentativa' }),
      404,
      'event_not_found',
    )

    expect(
      (await organizer.delete(`/api/events/${event.id}/participants/${joined.participantId}`))
        .status,
    ).toBe(204)
    await failure(await first.get(`/api/events/${event.id}`), 404, 'event_not_found')
    await failure(
      await first.put(`/api/events/${event.id}/wishlist`, { content: 'Outra tentativa' }),
      404,
      'event_not_found',
    )

    const detail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(
      detail.event.participants.some((participant) => participant.id === joined.participantId),
    ).toBe(false)
  })

  it('allows updates after the draw and shows the latest hint to the giver', async () => {
    const { organizer, first, second, third } = await setupClients()
    const event = await createEvent(organizer, { revealToOrganizer: true })
    await joinEvent(organizer, event.id, first)
    await joinEvent(organizer, event.id, second)
    await joinEvent(organizer, event.id, third)
    expect(
      (await first.put(`/api/events/${event.id}/wishlist`, { content: 'Pista antiga' })).status,
    ).toBe(200)

    await expireDeadline(event.id)
    expect((await organizer.post(`/api/events/${event.id}/draw`)).status).toBe(201)
    expect(
      (await first.put(`/api/events/${event.id}/wishlist`, { content: 'Pista nova' })).status,
    ).toBe(200)

    const mapResponse = await organizer.get(`/api/events/${event.id}/assignments`)
    expect(mapResponse.status).toBe(200)
    const { assignments } = (await mapResponse.json()) as { assignments: AssignmentView[] }
    const assignment = assignments.find((item) => item.receiverName === first.user.name)
    expect(assignment).toBeTruthy()

    const giver =
      [organizer, first, second, third].find(
        (client) => client.user.name === assignment?.giverName,
      ) ?? null
    expect(giver).not.toBeNull()
    if (!giver) return

    const ownResponse = await giver.get(`/api/events/${event.id}/assignment`)
    expect(ownResponse.status).toBe(200)
    const own = (await ownResponse.json()) as { assignment: MyAssignment }
    expect(own.assignment.receiverName).toBe(first.user.name)
    expect(own.assignment.receiverWishlist).toBe('Pista nova')

    const detail = await getJson<{ event: EventDetail }>(await giver.get(`/api/events/${event.id}`))
    expect(detail.event.myAssignment?.receiverWishlist).toBe('Pista nova')
  })
})

describe('group hints opt-in', () => {
  it('hides other participants hints by default but keeps the viewer own', async () => {
    const { organizer, first } = await setupClients()
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, first)
    expect(
      (await first.put(`/api/events/${event.id}/wishlist`, { content: 'Pista do primeiro' }))
        .status,
    ).toBe(200)
    expect(
      (await organizer.put(`/api/events/${event.id}/wishlist`, { content: 'Pista do organizador' }))
        .status,
    ).toBe(200)

    const organizerDetail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(organizerDetail.event.showGroupHints).toBe(false)
    expect(participantWishlist(organizerDetail.event, first)).toBeNull()
    expect(participantWishlist(organizerDetail.event, organizer)).toBe('Pista do organizador')

    const firstDetail = await getJson<{ event: EventDetail }>(
      await first.get(`/api/events/${event.id}`),
    )
    expect(participantWishlist(firstDetail.event, organizer)).toBeNull()
    expect(participantWishlist(firstDetail.event, first)).toBe('Pista do primeiro')
  })

  it('shares every hint when the organizer opts in', async () => {
    const { organizer, first, second } = await setupClients()
    const event = await createEvent(organizer, { showGroupHints: true })
    await joinEvent(organizer, event.id, first)
    await joinEvent(organizer, event.id, second)
    await first.put(`/api/events/${event.id}/wishlist`, { content: 'Pista A' })
    await second.put(`/api/events/${event.id}/wishlist`, { content: 'Pista B' })

    const detail = await getJson<{ event: EventDetail }>(await first.get(`/api/events/${event.id}`))
    expect(detail.event.showGroupHints).toBe(true)
    expect(participantWishlist(detail.event, second)).toBe('Pista B')
    expect(participantWishlist(detail.event, first)).toBe('Pista A')
  })

  it('lets the organizer toggle group hints while collecting', async () => {
    const { organizer, first } = await setupClients()
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, first)
    await first.put(`/api/events/${event.id}/wishlist`, { content: 'Pista' })

    const enabled = await organizer.patch(`/api/events/${event.id}/settings`, {
      showGroupHints: true,
    })
    expect(enabled.status).toBe(200)
    expect(((await enabled.json()) as { event: EventDetail }).event.showGroupHints).toBe(true)
    const visible = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(participantWishlist(visible.event, first)).toBe('Pista')

    const disabled = await organizer.patch(`/api/events/${event.id}/settings`, {
      showGroupHints: false,
    })
    expect(disabled.status).toBe(200)
    const hidden = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(participantWishlist(hidden.event, first)).toBeNull()
  })
})

describe('wishlist privacy in the database', () => {
  it('returns only accepted participants with hints through the event detail', async () => {
    const { organizer, first } = await setupClients()
    const event = await createEvent(organizer)
    const joined = await joinEvent(organizer, event.id, first)
    expect((await first.put(`/api/events/${event.id}/wishlist`, { content: 'Pista' })).status).toBe(
      200,
    )

    const count = await testEnv.DB.prepare(
      'SELECT COUNT(*) AS total FROM participant_wishlists WHERE participant_id = ?',
    )
      .bind(joined.participantId)
      .first<{ total: number }>()
    expect(count?.total).toBe(1)
  })
})
