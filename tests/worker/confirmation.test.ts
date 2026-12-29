import { describe, expect, it, vi } from 'vitest'

import type { EventDetail, InvitationPreview } from '../../shared/types'
import { runRetention } from '../../worker/archive/service'
import { deliverDueAssignmentEmails } from '../../worker/email/assignment-delivery'
import type {
  FmailWorkerBinding,
  SendEmailRequest,
  SendEmailResult,
} from '../../worker/email/fmail-contract'
import type { Env } from '../../worker/env'
import { RATE_LIMITS } from '../../worker/http/rate-limit'
import { testEnv } from './setup'
import {
  confirmEvent,
  createEvent,
  createInvite,
  drawEvent,
  expireDeadline,
  failure,
  getJson,
  joinEvent,
  signIn,
  type TestClient,
} from './helpers'

interface Fixture {
  organizer: TestClient
  guests: TestClient[]
  event: EventDetail
}

const setupAccepted = async (
  guestCount = 3,
  options: { reveal?: boolean } = {},
): Promise<Fixture> => {
  const suffix = crypto.randomUUID()
  const organizer = await signIn(`confirm-org-${suffix}@example.com`, 'Confirm Org')
  const guests: TestClient[] = []
  for (let index = 0; index < guestCount; index += 1) {
    guests.push(await signIn(`confirm-guest-${index}-${suffix}@example.com`, `Guest ${index}`))
  }
  const event = await createEvent(organizer, { revealToOrganizer: options.reveal ?? false })
  for (const guest of guests) await joinEvent(organizer, event.id, guest)
  return { organizer, guests, event }
}

const detailOf = async (client: TestClient, eventId: string): Promise<EventDetail> =>
  (await getJson<{ event: EventDetail }>(await client.get(`/api/events/${eventId}`))).event

interface DeliveryRow {
  assignment_id: string
  status: string
  idempotency_key: string
  attempt_number: number
  attempts: number
  last_error_code: string | null
  next_attempt_at: string | null
}

const deliveriesFor = async (eventId: string): Promise<DeliveryRow[]> => {
  const result = await testEnv.DB.prepare(
    `SELECT assignment_id, status, idempotency_key, attempt_number, attempts,
            last_error_code, next_attempt_at
       FROM assignment_email_deliveries
      WHERE event_id = ?
      ORDER BY assignment_id`,
  )
    .bind(eventId)
    .all<DeliveryRow>()
  return result.results
}

const assignmentsFor = async (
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

const participantIds = async (eventId: string): Promise<string[]> => {
  const result = await testEnv.DB.prepare(
    "SELECT id FROM participants WHERE event_id = ? AND status = 'accepted' AND role = 'participant' ORDER BY joined_at",
  )
    .bind(eventId)
    .all<{ id: string }>()
  return result.results.map((row) => row.id)
}

const countNotificationRows = async (eventId: string): Promise<number> => {
  const row = await testEnv.DB.prepare(
    'SELECT COUNT(*) AS total FROM notification_email_deliveries WHERE event_id = ?',
  )
    .bind(eventId)
    .first<{ total: number }>()
  return row?.total ?? 0
}

class FakeFmail implements FmailWorkerBinding {
  readonly calls: SendEmailRequest[] = []
  private readonly status: SendEmailResult['status']

  constructor(status: SendEmailResult['status'] = 'SENT') {
    this.status = status
  }

  async sendEmail(input: SendEmailRequest): Promise<SendEmailResult> {
    this.calls.push(input)
    return {
      sendId: this.status === 'SENT' ? 'send-1' : null,
      status: this.status,
      broker: this.status === 'SENT' ? 'aws-ses' : null,
      requestId: 'request-1',
      duplicate: false,
      ...(this.status === 'SENT' ? {} : { errorCode: 'PROVIDER_UNAVAILABLE' as const }),
    }
  }

  assignmentCalls(): SendEmailRequest[] {
    return this.calls.filter((call) => call.idempotencyKey.startsWith('assignment-email:'))
  }

  assignmentCallsForEvent(eventId: string): SendEmailRequest[] {
    return this.assignmentCalls().filter((call) => call.content.includes(`/events/${eventId}`))
  }
}

const withEmail = async <T>(binding: FmailWorkerBinding, run: () => Promise<T>): Promise<T> => {
  const originalEmail = testEnv.EMAIL
  const originalSender = testEnv.EMAIL_FROM
  try {
    testEnv.EMAIL = binding
    testEnv.EMAIL_FROM = 'noreply@example.com'
    return await run()
  } finally {
    testEnv.EMAIL = originalEmail
    testEnv.EMAIL_FROM = originalSender
  }
}

const retentionEnv = (binding?: FmailWorkerBinding): Env =>
  ({
    DB: testEnv.DB,
    ARCHIVE: testEnv.ARCHIVE,
    APP_ENV: 'test',
    APP_ORIGIN: 'http://localhost:8787',
    ...(binding ? { EMAIL: binding } : {}),
    EMAIL_FROM: 'noreply@example.com',
    ARCHIVE_ENABLED: 'true',
    ARCHIVE_SSEC_KEY: testEnv.ARCHIVE_SSEC_KEY,
  }) as Env

describe('draw confirmation', () => {
  it('confirms a provisional draw, releases assignment emails, and revokes active invitations', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)

    expect(await deliveriesFor(fixture.event.id)).toHaveLength(0)
    const postDrawInvitation = await createInvite(fixture.organizer, fixture.event.id)
    expect(postDrawInvitation.invitation.expiresAt).toBe(fixture.event.startsAt)

    const fake = new FakeFmail()
    const confirmed = await withEmail(fake, async () => {
      const response = await fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {})
      expect(response.status).toBe(200)
      return ((await response.json()) as { event: EventDetail }).event
    })

    expect(confirmed.status).toBe('confirmed')
    expect(confirmed.confirmedAt).toBeTruthy()
    expect(confirmed.permissions.canConfirm).toBe(false)
    expect(confirmed.permissions.canReschedule).toBe(false)
    expect(confirmed.permissions.canInvite).toBe(false)
    expect(confirmed.permissions.canChangeSettings).toBe(false)
    expect(confirmed.permissions.canRemoveParticipants).toBe(false)
    expect(confirmed.permissions.canLeave).toBe(false)
    expect(confirmed.permissions.canCancel).toBe(true)

    // Delivery is scheduled after the commit (waitUntil); wait for the outbox
    // to settle before asserting the final status.
    await vi.waitFor(async () => {
      const rows = await deliveriesFor(fixture.event.id)
      expect(rows).toHaveLength(4)
      expect(rows.every((row) => row.status === 'sent')).toBe(true)
    })
    const deliveries = await deliveriesFor(fixture.event.id)
    for (const row of deliveries) {
      expect(row.idempotency_key).toBe(`assignment-email:${row.assignment_id}:1`)
    }
    expect(fake.assignmentCalls()).toHaveLength(4)
    expect(new Set(fake.assignmentCalls().map((call) => call.idempotencyKey)).size).toBe(4)

    const invitation = await testEnv.DB.prepare(
      'SELECT revoked_at, revoke_reason FROM invitations WHERE id = ?',
    )
      .bind(postDrawInvitation.invitation.id)
      .first<{ revoked_at: string | null; revoke_reason: string | null }>()
    expect(invitation?.revoked_at).toBeTruthy()
    expect(invitation?.revoke_reason).toBe('event_confirmed')

    // No confirmation notice is queued; the assignment emails are the notification.
    expect(await countNotificationRows(fixture.event.id)).toBe(0)

    // Repeating confirmation is idempotent: no new rows and no new emails.
    const repeat = await withEmail(fake, () => confirmEvent(fixture.organizer, fixture.event.id))
    expect(repeat.status).toBe('confirmed')
    expect(repeat.confirmedAt).toBe(confirmed.confirmedAt)
    expect(await deliveriesFor(fixture.event.id)).toHaveLength(4)
    expect(fake.assignmentCalls()).toHaveLength(4)
  })

  it('shows the assignment before confirmation and gates the summary, retry, and delivery', async () => {
    const fixture = await setupAccepted(3, { reveal: true })
    await drawEvent(fixture.organizer, fixture.event.id)

    const guest = fixture.guests[0] as TestClient
    const guestDetail = await detailOf(guest, fixture.event.id)
    expect(guestDetail.status).toBe('drawn')
    expect(guestDetail.myAssignment).not.toBeNull()
    expect(guestDetail.assignmentEmails).toBeNull()

    const organizerDetail = await detailOf(fixture.organizer, fixture.event.id)
    expect(organizerDetail.assignmentEmails).toBeNull()
    expect(organizerDetail.assignments).toHaveLength(4)
    expect(organizerDetail.permissions.canConfirm).toBe(true)

    expect((await guest.get(`/api/events/${fixture.event.id}/assignment`)).status).toBe(200)

    const fake = new FakeFmail()
    await withEmail(fake, async () => {
      await failure(
        await fixture.organizer.post(`/api/events/${fixture.event.id}/assignment-emails/retry`, {}),
        409,
        'confirmation_not_available',
      )
    })

    const report = await deliverDueAssignmentEmails(retentionEnv(fake), {
      now: new Date(),
      eventId: fixture.event.id,
    })
    expect(report.attempted).toBe(0)
    expect(fake.assignmentCalls()).toHaveLength(0)
  })

  it('rejects confirmation before a draw, from non-organizers, and on terminal states', async () => {
    const fixture = await setupAccepted()
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {}),
      409,
      'confirmation_not_available',
    )

    const guest = fixture.guests[0] as TestClient
    const outsider = await signIn(`confirm-outsider-${crypto.randomUUID()}@example.com`, 'Outsider')
    await drawEvent(fixture.organizer, fixture.event.id)

    await failure(
      await guest.post(`/api/events/${fixture.event.id}/confirm`, {}),
      403,
      'organizer_only',
    )
    await failure(
      await outsider.post(`/api/events/${fixture.event.id}/confirm`, {}),
      404,
      'event_not_found',
    )

    const drawingFixture = await setupAccepted()
    await drawEvent(drawingFixture.organizer, drawingFixture.event.id)
    await testEnv.DB.prepare("UPDATE events SET status = 'drawing' WHERE id = ?")
      .bind(drawingFixture.event.id)
      .run()
    await failure(
      await drawingFixture.organizer.post(`/api/events/${drawingFixture.event.id}/confirm`, {}),
      409,
      'confirmation_not_available',
    )

    const cancelledFixture = await setupAccepted()
    await drawEvent(cancelledFixture.organizer, cancelledFixture.event.id)
    expect(
      (await cancelledFixture.organizer.post(`/api/events/${cancelledFixture.event.id}/cancel`, {}))
        .status,
    ).toBe(200)
    await failure(
      await cancelledFixture.organizer.post(`/api/events/${cancelledFixture.event.id}/confirm`, {}),
      409,
      'event_cancelled',
    )

    const archivedFixture = await setupAccepted()
    await drawEvent(archivedFixture.organizer, archivedFixture.event.id)
    await testEnv.DB.prepare("UPDATE events SET status = 'archived' WHERE id = ?")
      .bind(archivedFixture.event.id)
      .run()
    await failure(
      await archivedFixture.organizer.post(`/api/events/${archivedFixture.event.id}/confirm`, {}),
      410,
      'event_archived',
    )
  })

  it('deduplicates two concurrent confirmations and keeps one delivery per assignment', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)

    const fake = new FakeFmail()
    const [left, right] = await withEmail(fake, () =>
      Promise.all([
        fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {}),
        fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {}),
      ]),
    )

    expect([left.status, right.status]).toEqual([200, 200])
    expect(await deliveriesFor(fixture.event.id)).toHaveLength(4)
    expect(fake.assignmentCalls()).toHaveLength(4)
  })

  it('rate limits repeated confirmation calls', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)
    await confirmEvent(fixture.organizer, fixture.event.id)

    for (let attempt = 1; attempt < RATE_LIMITS.confirmDraw.limit; attempt += 1) {
      const response = await fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {})
      expect(response.status).toBe(200)
    }

    const blocked = await fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {})
    await failure(blocked, 429, 'rate_limited')
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
  })
})

describe('draw resolution', () => {
  it('requires an organizer, an existing draw, and a valid strategy', async () => {
    const fixture = await setupAccepted()
    const guest = fixture.guests[0] as TestClient
    const outsider = await signIn(
      `confirm-resolve-out-${crypto.randomUUID()}@example.com`,
      'Resolve Outsider',
    )

    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/draw/resolve`, {
        strategy: 'redraw',
      }),
      409,
      'draw_not_completed',
    )
    await failure(
      await guest.post(`/api/events/${fixture.event.id}/draw/resolve`, { strategy: 'redraw' }),
      403,
      'organizer_only',
    )
    await failure(
      await outsider.post(`/api/events/${fixture.event.id}/draw/resolve`, { strategy: 'redraw' }),
      404,
      'event_not_found',
    )

    await drawEvent(fixture.organizer, fixture.event.id)
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/draw/resolve`, {
        strategy: 'bogus',
      }),
      400,
      'validation_failed',
    )
    await failure(
      await guest.post(`/api/events/${fixture.event.id}/draw/resolve`, { strategy: 'redraw' }),
      403,
      'organizer_only',
    )
  })
})

describe('provisional draw changes', () => {
  it('blocks confirmation after a join and resolves it with a redraw', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)

    const lateGuest = await signIn(`confirm-late-${crypto.randomUUID()}@example.com`, 'Late Guest')
    const invitation = await createInvite(fixture.organizer, fixture.event.id)
    expect((await lateGuest.post(`/api/invitations/${invitation.token}/accept`, {})).status).toBe(
      200,
    )

    const staleDetail = await detailOf(fixture.organizer, fixture.event.id)
    expect(staleDetail.status).toBe('drawn')
    expect(staleDetail.participants).toHaveLength(5)
    expect(staleDetail.assignmentsStale).toBe(true)
    expect(staleDetail.permissions.canConfirm).toBe(false)
    expect(staleDetail.permissions.canRepairAssignments).toBe(false)
    expect(await deliveriesFor(fixture.event.id)).toHaveLength(0)

    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {}),
      409,
      'assignment_structure_stale',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/draw/resolve`, {
        strategy: 'repair',
      }),
      409,
      'repair_not_possible',
    )

    const resolved = await fixture.organizer.post(`/api/events/${fixture.event.id}/draw/resolve`, {
      strategy: 'redraw',
    })
    expect(resolved.status).toBe(200)
    const resolvedEvent = ((await resolved.json()) as { event: EventDetail }).event
    expect(resolvedEvent.assignmentsStale).toBe(false)
    expect(resolvedEvent.permissions.canConfirm).toBe(true)
    expect(resolvedEvent.draw?.revision).toBe(2)
    expect(resolvedEvent.status).toBe('drawn')
    expect(await deliveriesFor(fixture.event.id)).toHaveLength(0)

    const confirmed = await confirmEvent(fixture.organizer, fixture.event.id)
    expect(confirmed.status).toBe('confirmed')
    expect(await deliveriesFor(fixture.event.id)).toHaveLength(5)
    expect(await assignmentsFor(fixture.event.id)).toHaveLength(5)
  })

  it('blocks confirmation after an exit and resolves it with a repair over the remaining cycle', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)

    const leaver = fixture.guests[0] as TestClient
    expect((await leaver.post(`/api/events/${fixture.event.id}/leave`, {})).status).toBe(204)

    const detail = await detailOf(fixture.organizer, fixture.event.id)
    expect(detail.assignmentsStale).toBe(true)
    expect(detail.permissions.canConfirm).toBe(false)
    expect(detail.permissions.canRepairAssignments).toBe(true)
    expect(await countNotificationRows(fixture.event.id)).toBe(1)

    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {}),
      409,
      'assignment_structure_stale',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/draw/resolve`, {
        strategy: 'redraw',
      }),
      409,
      'not_enough_participants',
    )

    const repaired = await fixture.organizer.post(`/api/events/${fixture.event.id}/draw/resolve`, {
      strategy: 'repair',
    })
    expect(repaired.status).toBe(200)
    const repairedEvent = ((await repaired.json()) as { event: EventDetail }).event
    expect(repairedEvent.assignmentsStale).toBe(false)
    expect(repairedEvent.permissions.canConfirm).toBe(true)
    expect(repairedEvent.draw?.revision).toBe(2)
    expect(repairedEvent.draw?.strategy).toBe('repair')

    const confirmed = await confirmEvent(fixture.organizer, fixture.event.id)
    expect(confirmed.status).toBe('confirmed')
    expect(confirmed.participants).toHaveLength(3)
    expect(await deliveriesFor(fixture.event.id)).toHaveLength(3)
  })

  it('removes without a strategy and leaves the draw stale with no automatic redraw', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)
    const before = await assignmentsFor(fixture.event.id)
    const ids = await participantIds(fixture.event.id)

    const response = await fixture.organizer.post(
      `/api/events/${fixture.event.id}/participants/remove`,
      { participantIds: [ids[0]] },
    )
    expect(response.status).toBe(200)

    expect(await assignmentsFor(fixture.event.id)).toEqual(before)
    expect(await deliveriesFor(fixture.event.id)).toHaveLength(0)

    const detail = await detailOf(fixture.organizer, fixture.event.id)
    expect(detail.status).toBe('drawn')
    expect(detail.participants).toHaveLength(3)
    expect(detail.assignmentsStale).toBe(true)
    expect(detail.permissions.canConfirm).toBe(false)
    expect(await countNotificationRows(fixture.event.id)).toBe(1)
  })

  it('allows post-draw personal invitations only, expiring at the event start', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)

    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/invitations`, {
        email: '',
        kind: 'open',
      }),
      409,
      'invitations_closed',
    )

    // The normal invitation deadline no longer matters while the draw is provisional.
    await expireDeadline(fixture.event.id)

    const lateGuest = await signIn(
      `confirm-late-invite-${crypto.randomUUID()}@example.com`,
      'Late Invite',
    )
    const invitation = await createInvite(fixture.organizer, fixture.event.id)
    expect(invitation.invitation.expiresAt).toBe(fixture.event.startsAt)

    const preview = await getJson<InvitationPreview>(
      await lateGuest.get(`/api/invitations/${invitation.token}`),
    )
    expect(preview.status).toBe('open')
    expect(preview.eventStatus).toBe('drawn')
    expect(preview.deadline).toBe(fixture.event.startsAt)

    expect((await lateGuest.post(`/api/invitations/${invitation.token}/accept`, {})).status).toBe(
      200,
    )
    expect((await detailOf(fixture.organizer, fixture.event.id)).participants).toHaveLength(5)

    // Rotation works for pending personal invitations while the draw is provisional.
    const pendingInvite = await createInvite(fixture.organizer, fixture.event.id)
    const rotated = await fixture.organizer.post(
      `/api/events/${fixture.event.id}/invitations/${pendingInvite.invitation.id}/link`,
      {},
    )
    expect(rotated.status).toBe(200)

    // A removed member can come back through a new personal invitation.
    const removedGuest = fixture.guests[0] as TestClient
    const removedGuestId = (await detailOf(fixture.organizer, fixture.event.id)).participants.find(
      (participant) => participant.userId === removedGuest.user.id,
    )?.id as string
    expect(
      (
        await fixture.organizer.delete(
          `/api/events/${fixture.event.id}/participants/${removedGuestId}`,
        )
      ).status,
    ).toBe(204)

    const rejoinInvite = await createInvite(fixture.organizer, fixture.event.id)
    const rejoinPreview = await getJson<InvitationPreview>(
      await removedGuest.get(`/api/invitations/${rejoinInvite.token}`),
    )
    expect(rejoinPreview.status).toBe('removed')
    expect(
      (await removedGuest.post(`/api/invitations/${rejoinInvite.token}/accept`, {})).status,
    ).toBe(200)

    // Resolve the stale structure, then confirm: invitations close afterwards.
    expect(
      (
        await fixture.organizer.post(`/api/events/${fixture.event.id}/draw/resolve`, {
          strategy: 'redraw',
        })
      ).status,
    ).toBe(200)
    const pendingBeforeConfirm = await createInvite(fixture.organizer, fixture.event.id)
    const remainingInvitee = await signIn(
      `confirm-after-${crypto.randomUUID()}@example.com`,
      'After Confirm',
    )

    expect((await confirmEvent(fixture.organizer, fixture.event.id)).status).toBe('confirmed')

    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/invitations`, {
        email: '',
        kind: 'personal',
      }),
      409,
      'invitations_closed',
    )
    const afterPreview = await getJson<InvitationPreview>(
      await remainingInvitee.get(`/api/invitations/${pendingBeforeConfirm.token}`),
    )
    expect(afterPreview.status).toBe('closed')
    await failure(
      await remainingInvitee.post(`/api/invitations/${pendingBeforeConfirm.token}/accept`, {}),
      410,
      'invitation_revoked',
    )
  })
})

describe('confirmed event freeze', () => {
  it('locks every mutation except wishlist, retry, and cancellation', async () => {
    const fixture = await setupAccepted(3, { reveal: true })
    await drawEvent(fixture.organizer, fixture.event.id)
    await confirmEvent(fixture.organizer, fixture.event.id)

    const guest = fixture.guests[0] as TestClient
    const ids = await participantIds(fixture.event.id)

    await failure(
      await fixture.organizer.patch(`/api/events/${fixture.event.id}/settings`, {
        revealToOrganizer: false,
      }),
      409,
      'settings_locked',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/reschedule`, {
        timezone: 'UTC',
        startsAtLocal: '2031-01-10T19:00',
        deadlineLocal: '2031-01-05T12:00',
      }),
      409,
      'reschedule_closed',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/participants/remove`, {
        participantIds: [ids[0]],
      }),
      409,
      'removal_closed',
    )
    await failure(
      await fixture.organizer.delete(`/api/events/${fixture.event.id}/participants/${ids[0]}`),
      409,
      'removal_closed',
    )
    await failure(
      await guest.post(`/api/events/${fixture.event.id}/leave`, {}),
      409,
      'leave_closed',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/invitations`, {
        email: '',
        kind: 'personal',
      }),
      409,
      'invitations_closed',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/draw`, {}),
      409,
      'draw_already_completed',
    )
    await failure(
      await fixture.organizer.post(`/api/events/${fixture.event.id}/draw/resolve`, {
        strategy: 'redraw',
      }),
      409,
      'confirmation_not_available',
    )

    // Wishlist edits stay allowed.
    expect(
      (await guest.put(`/api/events/${fixture.event.id}/wishlist`, { content: 'Livro' })).status,
    ).toBe(200)
    expect((await guest.get(`/api/events/${fixture.event.id}/assignment`)).status).toBe(200)

    // Retry stays allowed once confirmed (with email configured).
    const fake = new FakeFmail()
    await withEmail(fake, async () => {
      const retry = await fixture.organizer.post(
        `/api/events/${fixture.event.id}/assignment-emails/retry`,
        {},
      )
      expect(retry.status).toBe(200)
    })

    // Cancellation stays available, and after it every mutation is rejected.
    const cancel = await fixture.organizer.post(`/api/events/${fixture.event.id}/cancel`, {})
    expect(cancel.status).toBe(200)
    const cancelledEvent = ((await cancel.json()) as { event: EventDetail }).event
    expect(cancelledEvent.status).toBe('cancelled')
    await failure(
      await guest.put(`/api/events/${fixture.event.id}/wishlist`, { content: 'Outro' }),
      409,
      'event_cancelled',
    )
  })

  it('suppresses pending assignment emails on cancellation', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)
    await confirmEvent(fixture.organizer, fixture.event.id)

    const pending = await deliveriesFor(fixture.event.id)
    expect(pending).toHaveLength(4)
    expect(pending.every((row) => row.status === 'pending')).toBe(true)

    expect(
      (await fixture.organizer.post(`/api/events/${fixture.event.id}/cancel`, {})).status,
    ).toBe(200)

    const afterCancel = await deliveriesFor(fixture.event.id)
    expect(afterCancel).toHaveLength(4)
    for (const row of afterCancel) {
      expect(row.status).toBe('failed')
      expect(row.last_error_code).toBe('EVENT_CANCELLED')
      expect(row.next_attempt_at).toBeNull()
    }

    const fake = new FakeFmail()
    const report = await deliverDueAssignmentEmails(retentionEnv(fake), {
      now: new Date(Date.now() + 60_000),
      eventId: fixture.event.id,
    })
    expect(report.attempted).toBe(0)
    expect(fake.assignmentCallsForEvent(fixture.event.id)).toHaveLength(0)

    const retention = await runRetention(retentionEnv(fake), new Date(Date.now() + 60_000))
    expect(retention.skipped).toBeNull()
    expect(fake.assignmentCallsForEvent(fixture.event.id)).toHaveLength(0)

    await withEmail(fake, async () => {
      await failure(
        await fixture.organizer.post(`/api/events/${fixture.event.id}/assignment-emails/retry`, {}),
        409,
        'event_cancelled',
      )
    })
  })

  it('suppresses assignment emails when a provisional drawn event is cancelled', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)

    const fake = new FakeFmail()
    await withEmail(fake, async () => {
      expect(
        (await fixture.organizer.post(`/api/events/${fixture.event.id}/cancel`, {})).status,
      ).toBe(200)
    })
    expect(fake.assignmentCalls()).toHaveLength(0)
    expect(await deliveriesFor(fixture.event.id)).toHaveLength(0)
  })

  it('resolves a race between confirmation and an exit without partial state', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const fixture = await setupAccepted()
      await drawEvent(fixture.organizer, fixture.event.id)
      const guest = fixture.guests[0] as TestClient

      const [confirmResponse, leaveResponse] = await Promise.all([
        fixture.organizer.post(`/api/events/${fixture.event.id}/confirm`, {}),
        guest.post(`/api/events/${fixture.event.id}/leave`, {}),
      ])

      const deliveries = await deliveriesFor(fixture.event.id)
      if (confirmResponse.status === 200) {
        expect(leaveResponse.status).toBe(409)
        expect(deliveries).toHaveLength(4)
      } else {
        expect(confirmResponse.status).toBe(409)
        expect(leaveResponse.status).toBe(204)
        expect(deliveries).toHaveLength(0)
      }
    }
  })
})

describe('legacy backfill compatibility', () => {
  it('keeps pending deliveries deliverable and confirm idempotent after the backfill', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)

    // Simulate a pre-0013 drawn event already backfilled as confirmed, with
    // the delivery rows the old draw path created.
    const confirmedAt = '2026-12-01T00:00:00.000Z'
    await testEnv.DB.batch([
      testEnv.DB.prepare('UPDATE events SET confirmed_at = ? WHERE id = ?').bind(
        confirmedAt,
        fixture.event.id,
      ),
      testEnv.DB.prepare(
        `INSERT INTO assignment_email_deliveries
           (assignment_id, event_id, status, idempotency_key, attempt_number, attempts,
            created_at, updated_at)
         SELECT id, event_id, 'pending', 'assignment-email:' || id || ':1', 1, 0, ?, ?
         FROM assignments WHERE event_id = ?`,
      ).bind(confirmedAt, confirmedAt, fixture.event.id),
    ])

    const detail = await detailOf(fixture.organizer, fixture.event.id)
    expect(detail.status).toBe('confirmed')
    expect(detail.confirmedAt).toBe(confirmedAt)

    const fake = new FakeFmail()
    const report = await deliverDueAssignmentEmails(retentionEnv(fake), {
      now: new Date(),
      eventId: fixture.event.id,
    })
    expect(report).toMatchObject({ attempted: 4, sent: 4 })
    expect(fake.assignmentCalls()).toHaveLength(4)

    const repeat = await confirmEvent(fixture.organizer, fixture.event.id)
    expect(repeat.status).toBe('confirmed')
    expect(await deliveriesFor(fixture.event.id)).toHaveLength(4)
  })
})

describe('confirmation retention', () => {
  it('archives the confirmed state in snapshot version 4', async () => {
    const fixture = await setupAccepted()
    await drawEvent(fixture.organizer, fixture.event.id)
    const confirmed = await confirmEvent(fixture.organizer, fixture.event.id)

    await testEnv.DB.prepare('UPDATE events SET starts_at = ? WHERE id = ?')
      .bind(new Date(Date.now() - 100 * 24 * 60 * 60 * 1000).toISOString(), fixture.event.id)
      .run()

    const report = await runRetention(retentionEnv(), new Date())
    expect(report.skipped).toBeNull()
    expect(report.archived).toBeGreaterThanOrEqual(1)

    const row = await testEnv.DB.prepare('SELECT archive_key FROM events WHERE id = ?')
      .bind(fixture.event.id)
      .first<{ archive_key: string }>()
    const object = await testEnv.ARCHIVE.get(row?.archive_key as string, {
      ssecKey: testEnv.ARCHIVE_SSEC_KEY,
    })
    const snapshot = JSON.parse(await (object as R2ObjectBody).text()) as {
      schemaVersion: number
      event: { id: string; confirmedAt: string | null }
      assignments: Array<{ giverName: string; receiverName: string }>
    }
    expect(snapshot.schemaVersion).toBe(4)
    expect(snapshot.event.id).toBe(fixture.event.id)
    expect(snapshot.event.confirmedAt).toBe(confirmed.confirmedAt)
    expect(snapshot.assignments).toHaveLength(4)

    await testEnv.DB.prepare('UPDATE events SET archived_at = ? WHERE id = ?')
      .bind(new Date(Date.now() - 200 * 24 * 60 * 60 * 1000).toISOString(), fixture.event.id)
      .run()
    const purge = await runRetention(retentionEnv(), new Date())
    expect(purge.purged).toBeGreaterThanOrEqual(1)
    expect(
      await testEnv.DB.prepare('SELECT COUNT(*) AS total FROM events WHERE id = ?')
        .bind(fixture.event.id)
        .first<{ total: number }>(),
    ).toEqual({ total: 0 })
  })
})
