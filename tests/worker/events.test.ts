import { describe, expect, it } from 'vitest'

import { createEvent, failure, getJson, joinEvent, signIn } from './helpers'
import type { EventDetail } from '../../shared/types'

describe('event creation', () => {
  it('normalizes organizer wall time to UTC and keeps the timezone', async () => {
    const organizer = await signIn('tz-organizer@example.com', 'Timezone Organizer')

    const event = await createEvent(organizer, {
      timezone: 'America/Sao_Paulo',
      startsAtLocal: '2030-12-24T20:00',
      deadlineLocal: '2030-12-20T20:00',
    })

    expect(event.startsAt).toBe('2030-12-24T23:00:00.000Z')
    expect(event.deadline).toBe('2030-12-20T23:00:00.000Z')
    expect(event.timezone).toBe('America/Sao_Paulo')
    expect(event.role).toBe('organizer')
    expect(event.status).toBe('collecting')
    expect(event.revealToOrganizer).toBe(false)
    expect(event.participants).toHaveLength(1)
    expect(event.invitations).toEqual([])
  })

  it('rejects a deadline after the event start', async () => {
    const organizer = await signIn('bad-deadline@example.com', 'Bad Deadline')

    const response = await organizer.post('/api/events', {
      title: 'Late deadline',
      location: 'Somewhere',
      timezone: 'UTC',
      startsAtLocal: '2030-12-24T20:00',
      deadlineLocal: '2030-12-25T20:00',
      revealToOrganizer: false,
    })

    const problem = await failure(response, 400, 'deadline_after_event')
    expect(problem.fields?.deadlineLocal).toBeTruthy()
  })

  it('rejects a deadline in the past', async () => {
    const organizer = await signIn('past-deadline@example.com', 'Past Deadline')

    const response = await organizer.post('/api/events', {
      title: 'Old deadline',
      location: 'Somewhere',
      timezone: 'UTC',
      startsAtLocal: '2020-12-24T20:00',
      deadlineLocal: '2020-12-20T20:00',
      revealToOrganizer: false,
    })

    await failure(response, 400, 'deadline_in_past')
  })

  it('validates required fields', async () => {
    const organizer = await signIn('validation@example.com', 'Validation')

    const response = await organizer.post('/api/events', {
      title: '',
      location: '',
      timezone: 'UTC',
      startsAtLocal: '2030-12-24T20:00',
      deadlineLocal: '2030-12-20T20:00',
    })

    const problem = await failure(response, 400, 'validation_failed')
    expect(problem.fields?.title).toBeTruthy()
    expect(problem.fields?.location).toBeTruthy()
  })

  it('rejects an invalid IANA timezone', async () => {
    const organizer = await signIn('bad-tz@example.com', 'Bad Timezone')

    const response = await organizer.post('/api/events', {
      title: 'Bad timezone',
      location: 'Somewhere',
      timezone: 'Mars/Olympus',
      startsAtLocal: '2030-12-24T20:00',
      deadlineLocal: '2030-12-20T20:00',
    })

    await failure(response, 400, 'invalid_datetime')
  })
})

describe('event access', () => {
  it('lists events for accepted members only', async () => {
    const organizer = await signIn('list-organizer@example.com', 'List Organizer')
    const event = await createEvent(organizer)

    const list = await getJson<{ events: Array<{ id: string }> }>(
      await organizer.get('/api/events'),
    )
    expect(list.events.map((item) => item.id)).toContain(event.id)

    const outsider = await signIn('list-outsider@example.com', 'List Outsider')
    const outsiderList = await getJson<{ events: Array<{ id: string }> }>(
      await outsider.get('/api/events'),
    )
    expect(outsiderList.events.map((item) => item.id)).not.toContain(event.id)
  })

  it('returns 404 to non-members rather than disclosing the event', async () => {
    const organizer = await signIn('private-organizer@example.com', 'Private Organizer')
    const event = await createEvent(organizer)
    const outsider = await signIn('private-outsider@example.com', 'Private Outsider')

    await failure(await outsider.get(`/api/events/${event.id}`), 404, 'event_not_found')
  })

  it('lets accepted participants view the event', async () => {
    const organizer = await signIn('view-organizer@example.com', 'View Organizer')
    const participant = await signIn('view-participant@example.com', 'View Participant')
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, participant)

    const response = await participant.get(`/api/events/${event.id}`)
    expect(response.status).toBe(200)

    const detail = (await response.json()) as { event: EventDetail }
    expect(detail.event.role).toBe('participant')
    expect(detail.event.participants).toHaveLength(2)
    expect(detail.event.invitations).toBeNull()
  })
})

describe('event settings', () => {
  it('allows the organizer to enable the reveal map before the draw', async () => {
    const organizer = await signIn('reveal-organizer@example.com', 'Reveal Organizer')
    const event = await createEvent(organizer)

    const response = await organizer.patch(`/api/events/${event.id}/settings`, {
      revealToOrganizer: true,
    })

    expect(response.status).toBe(200)
    const detail = (await response.json()) as { event: EventDetail }
    expect(detail.event.revealToOrganizer).toBe(true)
  })

  it('forbids participants from changing settings', async () => {
    const organizer = await signIn('settings-organizer@example.com', 'Settings Organizer')
    const participant = await signIn('settings-participant@example.com', 'Settings Participant')
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, participant)

    const response = await participant.patch(`/api/events/${event.id}/settings`, {
      revealToOrganizer: true,
    })

    await failure(response, 403, 'organizer_only')
  })
})

describe('participant removal', () => {
  it('removes a participant before the draw', async () => {
    const organizer = await signIn('remove-organizer@example.com', 'Remove Organizer')
    const participant = await signIn('remove-participant@example.com', 'Remove Participant')
    const event = await createEvent(organizer)
    const joined = await joinEvent(organizer, event.id, participant)

    const response = await organizer.delete(
      `/api/events/${event.id}/participants/${joined.participantId}`,
    )
    expect(response.status).toBe(204)

    const detail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(detail.event.participants).toHaveLength(1)

    await failure(await participant.get(`/api/events/${event.id}`), 404, 'event_not_found')
  })

  it('cannot remove the organizer', async () => {
    const organizer = await signIn('self-remove@example.com', 'Self Remove')
    const event = await createEvent(organizer)
    const organizerParticipant = event.participants.find((item) => item.role === 'organizer')

    const response = await organizer.delete(
      `/api/events/${event.id}/participants/${organizerParticipant?.id}`,
    )

    await failure(response, 400, 'cannot_remove_organizer')
  })

  it('forbids participants from removing others', async () => {
    const organizer = await signIn('guard-organizer@example.com', 'Guard Organizer')
    const participant = await signIn('guard-participant@example.com', 'Guard Participant')
    const event = await createEvent(organizer)
    const joined = await joinEvent(organizer, event.id, participant)

    const response = await participant.delete(
      `/api/events/${event.id}/participants/${joined.participantId}`,
    )

    await failure(response, 403, 'organizer_only')
  })
})
