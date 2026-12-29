import { describe, expect, it } from 'vitest'

import type { EventDetail } from '../../shared/types'
import { supersedeDraw } from '../../worker/data/draws'
import { deliverDueNotificationEmails } from '../../worker/email/notification-delivery'
import type {
  FmailWorkerBinding,
  SendEmailRequest,
  SendEmailResult,
} from '../../worker/email/fmail-contract'
import type { Env } from '../../worker/env'
import { testEnv } from './setup'
import { createEvent, failure, getJson, joinEvent, signIn, type TestClient } from './helpers'

const sentResult = (): SendEmailResult => ({
  sendId: 'send-1',
  status: 'SENT',
  broker: 'aws-ses',
  providerMessageId: 'provider-1',
  requestId: 'request-1',
  duplicate: false,
})

class FakeFmail implements FmailWorkerBinding {
  readonly calls: SendEmailRequest[] = []

  async sendEmail(input: SendEmailRequest): Promise<SendEmailResult> {
    this.calls.push(input)
    return sentResult()
  }
}

const envWith = (binding?: FmailWorkerBinding, sender = 'noreply@example.com'): Env =>
  ({
    DB: testEnv.DB,
    ARCHIVE: testEnv.ARCHIVE,
    APP_ENV: 'test',
    APP_ORIGIN: 'http://localhost:8787',
    ...(binding ? { EMAIL: binding } : {}),
    ...(sender ? { EMAIL_FROM: sender } : {}),
  }) as Env

interface Fixture {
  organizer: TestClient
  guests: TestClient[]
  event: EventDetail
}

const setupCollecting = async (guestCount: number): Promise<Fixture> => {
  const suffix = crypto.randomUUID()
  const organizer = await signIn(`remove-organizer-${suffix}@example.com`, 'Remove Organizer')
  const guests: TestClient[] = []
  for (let index = 0; index < guestCount; index += 1) {
    guests.push(await signIn(`remove-guest-${index}-${suffix}@example.com`, `Guest ${index}`))
  }
  const event = await createEvent(organizer)
  for (const guest of guests) await joinEvent(organizer, event.id, guest)
  return { organizer, guests, event }
}

const setupDrawn = async (guestCount: number): Promise<Fixture> => {
  const fixture = await setupCollecting(guestCount)
  const response = await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`)
  expect(response.status).toBe(201)
  return fixture
}

const detailOf = async (client: TestClient, eventId: string): Promise<EventDetail> =>
  (await getJson<{ event: EventDetail }>(await client.get(`/api/events/${eventId}`))).event

const participantIds = async (eventId: string): Promise<string[]> => {
  const result = await testEnv.DB.prepare(
    "SELECT id FROM participants WHERE event_id = ? AND status = 'accepted' AND role = 'participant' ORDER BY joined_at",
  )
    .bind(eventId)
    .all<{ id: string }>()
  return result.results.map((row) => row.id)
}

const assignments = async (
  eventId: string,
): Promise<Array<{ giver: string; receiver: string }>> => {
  const result = await testEnv.DB.prepare(
    `SELECT giver_participant_id AS giver, receiver_participant_id AS receiver
     FROM assignments WHERE event_id = ?`,
  )
    .bind(eventId)
    .all<{ giver: string; receiver: string }>()
  return result.results
}

interface NotificationRow {
  kind: string
  recipient_user_id: string
  subject_participant_id: string | null
  status: string
  idempotency_key: string
}

const notifications = async (eventId: string): Promise<NotificationRow[]> => {
  const result = await testEnv.DB.prepare(
    `SELECT kind, recipient_user_id, subject_participant_id, status, idempotency_key
     FROM notification_email_deliveries WHERE event_id = ? ORDER BY created_at, id`,
  )
    .bind(eventId)
    .all<NotificationRow>()
  return result.results
}

const userEmail = async (userId: string): Promise<string> => {
  const row = await testEnv.DB.prepare('SELECT email FROM users WHERE id = ?')
    .bind(userId)
    .first<{ email: string }>()
  return row?.email ?? ''
}

/** Follows the cycle and returns the ordered ring of givers. */
const ringOf = (pairs: Array<{ giver: string; receiver: string }>): string[] => {
  const receiverOf = new Map(pairs.map((pair) => [pair.giver, pair.receiver]))
  const start = pairs[0]?.giver as string
  const ring: string[] = []
  let current = start
  for (let step = 0; step < pairs.length; step += 1) {
    ring.push(current)
    current = receiverOf.get(current) as string
  }
  expect(current).toBe(start)
  return ring
}

describe('participant exit', () => {
  it('leaves while collecting, loses access, and notifies the organizer', async () => {
    const fixture = await setupCollecting(1)
    const guest = fixture.guests[0] as TestClient

    expect((await guest.post(`/api/events/${fixture.event.id}/leave`, {})).status).toBe(204)

    await failure(await guest.get(`/api/events/${fixture.event.id}`), 404, 'event_not_found')

    const rows = await notifications(fixture.event.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: 'participant_left',
      recipient_user_id: fixture.organizer.user.id,
      status: 'pending',
    })
    expect(rows[0]?.subject_participant_id).toBeTruthy()
  })

  it('is allowed after the draw and closed after confirmation', async () => {
    const drawn = await setupDrawn(3)
    const guest = drawn.guests[0] as TestClient
    expect((await guest.post(`/api/events/${drawn.event.id}/leave`, {})).status).toBe(204)
    await failure(await guest.get(`/api/events/${drawn.event.id}`), 404, 'event_not_found')
    await failure(
      await drawn.organizer.post(`/api/events/${drawn.event.id}/leave`, {}),
      400,
      'cannot_leave_organizer',
    )

    const confirmed = await setupDrawn(3)
    const confirm = await confirmed.organizer.post(`/api/events/${confirmed.event.id}/confirm`, {})
    expect(confirm.status).toBe(200)
    const remaining = confirmed.guests[1] as TestClient
    await failure(
      await remaining.post(`/api/events/${confirmed.event.id}/leave`, {}),
      409,
      'leave_closed',
    )
  })
})

describe('organizer batch removal before the draw', () => {
  it('removes every selected participant and queues one notice each', async () => {
    const fixture = await setupCollecting(3)
    const ids = await participantIds(fixture.event.id)

    const response = await fixture.organizer.post(
      `/api/events/${fixture.event.id}/participants/remove`,
      { participantIds: [ids[0], ids[2]] },
    )
    expect(response.status).toBe(200)
    const detail = (await response.json()) as { event: EventDetail }
    expect(detail.event.participants).toHaveLength(2)

    const rows = await notifications(fixture.event.id)
    expect(rows).toHaveLength(2)
    expect(rows.every((row) => row.kind === 'participant_removed')).toBe(true)
    expect(new Set(rows.map((row) => row.idempotency_key)).size).toBe(2)
  })

  it('rejects the whole batch when one id is unknown, duplicated, or the organizer', async () => {
    const fixture = await setupCollecting(2)
    const ids = await participantIds(fixture.event.id)
    const organizerId = fixture.event.participants.find((row) => row.role === 'organizer')?.id

    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
        participantIds: [ids[0], crypto.randomUUID()],
      }),
      404,
      'participant_not_found',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
        participantIds: [ids[0], ids[0]],
      }),
      400,
      'duplicate_participants',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
        participantIds: [organizerId],
      }),
      400,
      'cannot_remove_organizer',
    )

    expect(await participantIds(fixture.event.id)).toHaveLength(2)
    expect(await notifications(fixture.event.id)).toHaveLength(0)
  })
})

describe('post-draw removal', () => {
  it('removes without a strategy and leaves the draw stale until it is resolved', async () => {
    const fixture = await setupDrawn(3)
    const ids = await participantIds(fixture.event.id)
    const before = await assignments(fixture.event.id)

    const response = await fixture.organizer.post(
      `/api/events/${fixture.event.id}/participants/remove`,
      { participantIds: [ids[0]] },
    )
    expect(response.status).toBe(200)

    expect(await participantIds(fixture.event.id)).toHaveLength(2)
    expect(await assignments(fixture.event.id)).toEqual(before)

    const detail = await detailOf(fixture.organizer, fixture.event.id)
    expect(detail.assignmentsStale).toBe(true)
    expect(detail.permissions.canConfirm).toBe(false)

    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {}),
      409,
      'assignment_structure_stale',
    )
  })

  it('rejects a redraw that would leave fewer than four participants', async () => {
    const fixture = await setupDrawn(3)
    const ids = await participantIds(fixture.event.id)
    const before = await assignments(fixture.event.id)

    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
        participantIds: [ids[0]],
        strategy: 'redraw',
      }),
      409,
      'not_enough_participants',
    )

    expect(await assignments(fixture.event.id)).toEqual(before)
    expect(await participantIds(fixture.event.id)).toHaveLength(3)
  })

  it('repairs the cycle around removed participants and keeps a valid single cycle', async () => {
    const fixture = await setupDrawn(4)
    const before = ringOf(await assignments(fixture.event.id))
    const guestIds = await participantIds(fixture.event.id)
    const removed = [guestIds[0] as string, guestIds[1] as string]

    const response = await fixture.organizer.post(
      `/api/events/${fixture.event.id}/participants/remove`,
      { participantIds: removed, strategy: 'repair' },
    )
    expect(response.status).toBe(200)

    const survivors = before.filter((id) => !removed.includes(id))
    const after = await assignments(fixture.event.id)
    expect(after).toHaveLength(survivors.length)
    expect(ringOf(after).sort()).toEqual([...survivors].sort())

    // Each survivor now points to the next survivor in the original ring.
    for (const giver of survivors) {
      const index = before.indexOf(giver)
      let expected = before[(index + 1) % before.length] as string
      while (removed.includes(expected)) {
        expected = before[(before.indexOf(expected) + 1) % before.length] as string
      }
      expect(after.find((pair) => pair.giver === giver)?.receiver).toBe(expected)
    }

    const detail = await detailOf(fixture.organizer, fixture.event.id)
    expect(detail.draw).toMatchObject({ revision: 2, strategy: 'repair' })
    expect(detail.participants).toHaveLength(3)
  })

  it('redraws all survivors and records the revision without sending emails', async () => {
    const fixture = await setupDrawn(4)
    const ids = await participantIds(fixture.event.id)

    const response = await fixture.organizer.post(
      `/api/events/${fixture.event.id}/participants/remove`,
      { participantIds: [ids[0]], strategy: 'redraw' },
    )
    expect(response.status).toBe(200)

    const after = await assignments(fixture.event.id)
    expect(after).toHaveLength(4)
    expect(new Set(after.map((pair) => pair.giver)).size).toBe(4)
    expect(new Set(after.map((pair) => pair.receiver)).size).toBe(4)
    expect(after.every((pair) => pair.giver !== pair.receiver)).toBe(true)

    const deliveriesBeforeConfirm = await testEnv.DB.prepare(
      'SELECT assignment_id FROM assignment_email_deliveries WHERE event_id = ?',
    )
      .bind(fixture.event.id)
      .all<{ assignment_id: string }>()
    expect(deliveriesBeforeConfirm.results).toHaveLength(0)

    const detail = await detailOf(fixture.organizer, fixture.event.id)
    expect(detail.draw).toMatchObject({ revision: 2, strategy: 'redraw' })
    expect(detail.assignmentsStale).toBe(false)
    expect(detail.permissions.canConfirm).toBe(true)

    const confirmed = await fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {})
    expect(confirmed.status).toBe(200)

    const deliveries = await testEnv.DB.prepare(
      'SELECT assignment_id FROM assignment_email_deliveries WHERE event_id = ?',
    )
      .bind(fixture.event.id)
      .all<{ assignment_id: string }>()
    expect(deliveries.results).toHaveLength(4)

    const history = await testEnv.DB.prepare(
      'SELECT revision, strategy, participant_count FROM draw_revisions WHERE event_id = ?',
    )
      .bind(fixture.event.id)
      .all<{ revision: number; strategy: string; participant_count: number }>()
    expect(history.results).toEqual([{ revision: 1, strategy: 'initial', participant_count: 5 }])
  })

  it('is organizer-only and rejects a duplicated id without changes', async () => {
    const fixture = await setupDrawn(3)
    const ids = await participantIds(fixture.event.id)
    const outsider = await signIn(
      `remove-outsider-${crypto.randomUUID()}@example.com`,
      'Remove Outsider',
    )

    await failure(
      await outsider.post(`/api/events/${fixture.event.id}/participants/remove`, {
        participantIds: [ids[0]],
        strategy: 'repair',
      }),
      404,
      'event_not_found',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
        participantIds: [ids[0], ids[0]],
        strategy: 'repair',
      }),
      400,
      'duplicate_participants',
    )
    expect(await assignments(fixture.event.id)).toHaveLength(4)
  })

  it('rejects a stale supersede and leaves the current draw untouched', async () => {
    const fixture = await setupDrawn(4)
    const ids = await participantIds(fixture.event.id)
    const draw = await testEnv.DB.prepare(
      'SELECT revision, participant_count FROM draws WHERE event_id = ?',
    )
      .bind(fixture.event.id)
      .first<{ revision: number; participant_count: number }>()

    expect(
      (
        await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
          participantIds: [ids[0]],
          strategy: 'repair',
        })
      ).status,
    ).toBe(200)
    const afterFirst = await assignments(fixture.event.id)

    // Same expected revision as the request that already won. Without the
    // per-transition token, the later statements would match revision 2 and
    // rewrite the current assignments.
    const stale = await supersedeDraw(testEnv.DB, {
      eventId: fixture.event.id,
      expectedRevision: draw?.revision ?? 1,
      expectedAcceptedCount: 5,
      previousStrategy: 'initial',
      previousParticipantCount: draw?.participant_count ?? 5,
      createdBy: fixture.organizer.user.id,
      now: new Date().toISOString(),
      strategy: 'redraw',
      algorithm: 'sattolo-single-cycle',
      removedParticipantIds: [ids[1] as string],
      pairs: afterFirst.map((pair) => ({
        giverParticipantId: pair.giver,
        receiverParticipantId: pair.receiver,
      })),
    })

    expect(stale).toBe(false)
    expect(await assignments(fixture.event.id)).toEqual(afterFirst)
    const history = await testEnv.DB.prepare(
      'SELECT COUNT(*) AS total FROM draw_revisions WHERE event_id = ?',
    )
      .bind(fixture.event.id)
      .first<{ total: number }>()
    expect(history?.total).toBe(1)
  })

  it('queues a removal notice from the legacy single-participant endpoint', async () => {
    const fixture = await setupCollecting(1)
    const ids = await participantIds(fixture.event.id)

    expect(
      (await fixture.organizer.delete(`/api/events/${fixture.event.id}/participants/${ids[0]}`))
        .status,
    ).toBe(204)

    const rows = await notifications(fixture.event.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.kind).toBe('participant_removed')
  })
})

describe('notification emails', () => {
  it('delivers each notice once with no assignment disclosure', async () => {
    const fixture = await setupDrawn(3)
    const guest = fixture.guests[0] as TestClient
    const detail = await detailOf(fixture.organizer, fixture.event.id)
    const guestId = detail.participants.find((row) => row.userId === guest.user.id)?.id as string
    const otherNames = detail.participants
      .filter((row) => row.id !== guestId)
      .map((row) => row.name)

    expect(
      (
        await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
          participantIds: [guestId],
          strategy: 'repair',
        })
      ).status,
    ).toBe(200)

    const binding = new FakeFmail()
    const report = await deliverDueNotificationEmails(envWith(binding), {
      now: new Date(),
      eventId: fixture.event.id,
    })
    expect(report).toMatchObject({ attempted: 1, sent: 1 })

    const call = binding.calls[0] as SendEmailRequest
    expect(call.to).toBe(guest.user.email)
    expect(call.content).toContain(fixture.event.title)
    expect(call.content).not.toContain('Você vai presentear')
    for (const name of otherNames) expect(call.content).not.toContain(name)
    expect(call.subject).not.toContain(detail.participants[0]?.name ?? '')

    const second = await deliverDueNotificationEmails(envWith(binding), {
      now: new Date(),
      eventId: fixture.event.id,
    })
    expect(second.attempted).toBe(0)
    expect(binding.calls).toHaveLength(1)
  })

  it('leaves notices pending when email is not configured', async () => {
    const fixture = await setupCollecting(1)
    const ids = await participantIds(fixture.event.id)
    await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
      participantIds: [ids[0]],
    })

    const binding = new FakeFmail()
    const report = await deliverDueNotificationEmails(envWith(binding, ''), {
      now: new Date(),
      eventId: fixture.event.id,
    })
    expect(report.attempted).toBe(0)
    expect(binding.calls).toHaveLength(0)
    expect((await notifications(fixture.event.id))[0]?.status).toBe('pending')
  })

  it('queues cancellation notices for active non-organizers exactly once', async () => {
    const fixture = await setupCollecting(2)
    expect(
      (await fixture.organizer.post(`/api/events/${fixture.event.id}/cancel`, {})).status,
    ).toBe(200)

    const first = await notifications(fixture.event.id)
    expect(first).toHaveLength(2)
    expect(first.every((row) => row.kind === 'event_cancelled')).toBe(true)
    expect(first.every((row) => row.recipient_user_id !== fixture.organizer.user.id)).toBe(true)
    expect(new Set(first.map((row) => row.recipient_user_id))).toEqual(
      new Set(fixture.guests.map((guest) => guest.user.id)),
    )

    expect(
      (await fixture.organizer.post(`/api/events/${fixture.event.id}/cancel`, {})).status,
    ).toBe(200)
    expect(await notifications(fixture.event.id)).toHaveLength(2)
  })

  it('does not notify removed members on cancellation', async () => {
    const fixture = await setupCollecting(2)
    const ids = await participantIds(fixture.event.id)
    await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
      participantIds: [ids[0]],
    })
    await fixture.organizer.post(`/api/events/${fixture.event.id}/cancel`, {})

    const rows = await notifications(fixture.event.id)
    const removedUser = fixture.guests[0]?.user.id
    expect(rows.filter((row) => row.kind === 'event_cancelled')).toHaveLength(1)
    expect(
      rows.some((row) => row.recipient_user_id === removedUser && row.kind === 'event_cancelled'),
    ).toBe(false)
  })

  it('notifies participants when a drawn event is cancelled', async () => {
    const fixture = await setupDrawn(3)
    expect(
      (await fixture.organizer.post(`/api/events/${fixture.event.id}/cancel`, {})).status,
    ).toBe(200)

    const rows = await notifications(fixture.event.id)
    expect(rows.filter((row) => row.kind === 'event_cancelled')).toHaveLength(3)
    expect(rows.every((row) => row.recipient_user_id !== fixture.organizer.user.id)).toBe(true)
  })

  it('notifies the organizer when someone leaves', async () => {
    const fixture = await setupCollecting(1)
    const guest = fixture.guests[0] as TestClient
    await guest.post(`/api/events/${fixture.event.id}/leave`, {})

    const binding = new FakeFmail()
    await deliverDueNotificationEmails(envWith(binding), {
      now: new Date(),
      eventId: fixture.event.id,
    })

    expect(binding.calls).toHaveLength(1)
    expect(binding.calls[0]?.to).toBe(await userEmail(fixture.organizer.user.id))
    expect(binding.calls[0]?.content).toContain(guest.user.name)
  })
})
