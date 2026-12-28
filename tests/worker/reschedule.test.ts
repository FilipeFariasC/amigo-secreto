import { describe, expect, it } from 'vitest'

import type { EventDetail, InvitationPreview } from '../../shared/types'
import { runRetention } from '../../worker/archive/service'
import { insertInvitation } from '../../worker/data/invitations'
import type { Env } from '../../worker/env'
import type { FmailWorkerBinding, SendEmailRequest } from '../../worker/email/fmail-contract'
import { RATE_LIMITS } from '../../worker/http/rate-limit'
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

const reschedulePath = (eventId: string): string => `/api/events/${eventId}/reschedule`

interface InvitationSnapshot {
  expires_at: string
  consumed_at: string | null
  revoked_at: string | null
  email_status: string
  email_last_attempt_at: string | null
  email_attempts: number
  email_idempotency_key: string | null
}

const invitationRow = (id: string): Promise<InvitationSnapshot | null> =>
  testEnv.DB.prepare(
    `SELECT expires_at, consumed_at, revoked_at, email_status, email_last_attempt_at,
            email_attempts, email_idempotency_key
       FROM invitations WHERE id = ?`,
  )
    .bind(id)
    .first<InvitationSnapshot>()

const eventSchedule = async (eventId: string) =>
  testEnv.DB.prepare(
    'SELECT timezone, starts_at, invitation_deadline, updated_at FROM events WHERE id = ?',
  )
    .bind(eventId)
    .first<{
      timezone: string
      starts_at: string
      invitation_deadline: string
      updated_at: string
    }>()

const countEventRows = async (
  table: 'notification_email_deliveries' | 'assignment_email_deliveries',
  eventId: string,
): Promise<number> => {
  const row = await testEnv.DB.prepare(`SELECT COUNT(*) AS total FROM ${table} WHERE event_id = ?`)
    .bind(eventId)
    .first<{ total: number }>()
  return row?.total ?? 0
}

class CountingFmail implements FmailWorkerBinding {
  calls = 0

  async sendEmail(_input: SendEmailRequest) {
    this.calls += 1
    return {
      sendId: 'send-1',
      status: 'SENT' as const,
      broker: 'aws-ses' as const,
      providerMessageId: 'provider-1',
      requestId: 'request-1',
      duplicate: false,
    }
  }
}

const retentionEnv = (): Env =>
  ({
    DB: testEnv.DB,
    ARCHIVE: testEnv.ARCHIVE,
    APP_ENV: 'test',
    APP_ORIGIN: 'http://localhost:8787',
    ARCHIVE_ENABLED: 'true',
    ARCHIVE_SSEC_KEY: testEnv.ARCHIVE_SSEC_KEY,
  }) as Env

describe('event reschedule', () => {
  it('updates start, deadline, and timezone while collecting', async () => {
    const organizer = await signIn(
      `reschedule-org-${crypto.randomUUID()}@example.com`,
      'Reschedule Org',
    )
    const event = await createEvent(organizer, {
      description: 'Leve um presente',
      location: 'Sala',
    })

    const response = await organizer.post(reschedulePath(event.id), {
      timezone: 'America/Sao_Paulo',
      startsAtLocal: '2031-01-10T19:00',
      deadlineLocal: '2031-01-05T12:00',
    })

    expect(response.status).toBe(200)
    const payload = (await response.json()) as { event: EventDetail }
    expect(payload.event.startsAt).toBe('2031-01-10T22:00:00.000Z')
    expect(payload.event.deadline).toBe('2031-01-05T15:00:00.000Z')
    expect(payload.event.timezone).toBe('America/Sao_Paulo')
    expect(payload.event.status).toBe('collecting')
    expect(payload.event.title).toBe(event.title)
    expect(payload.event.location).toBe('Sala')
    expect(payload.event.description).toBe('Leve um presente')
    expect(payload.event.permissions.canReschedule).toBe(true)
    expect(payload.event.permissions.canInvite).toBe(true)
    expect(payload.event.drawReadiness.deadlinePassed).toBe(false)

    const row = await eventSchedule(event.id)
    expect(row?.starts_at).toBe('2031-01-10T22:00:00.000Z')
    expect(row?.invitation_deadline).toBe('2031-01-05T15:00:00.000Z')
    expect(row?.timezone).toBe('America/Sao_Paulo')

    const createdAfter = await createInvite(organizer, event.id)
    expect(createdAfter.invitation.expiresAt).toBe('2031-01-05T15:00:00.000Z')
  })

  it('exposes canReschedule only to the organizer of a collecting event', async () => {
    const suffix = crypto.randomUUID()
    const organizer = await signIn(`reschedule-perm-org-${suffix}@example.com`, 'Perm Org')
    const participant = await signIn(`reschedule-perm-part-${suffix}@example.com`, 'Perm Part')
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, participant)

    const organizerDetail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(organizerDetail.event.permissions.canReschedule).toBe(true)

    const participantDetail = await getJson<{ event: EventDetail }>(
      await participant.get(`/api/events/${event.id}`),
    )
    expect(participantDetail.event.permissions.canReschedule).toBe(false)

    expect((await organizer.post(`/api/events/${event.id}/cancel`)).status).toBe(200)
    const cancelledDetail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(cancelledDetail.event.permissions.canReschedule).toBe(false)
  })

  it('requires the organizer and a known event', async () => {
    const suffix = crypto.randomUUID()
    const organizer = await signIn(`reschedule-auth-org-${suffix}@example.com`, 'Auth Org')
    const member = await signIn(`reschedule-auth-member-${suffix}@example.com`, 'Auth Member')
    const outsider = await signIn(`reschedule-auth-out-${suffix}@example.com`, 'Auth Outsider')
    const event = await createEvent(organizer)
    await joinEvent(organizer, event.id, member)
    const body = {
      timezone: 'UTC',
      startsAtLocal: '2031-01-10T19:00',
      deadlineLocal: '2031-01-05T12:00',
    }

    await failure(await member.post(reschedulePath(event.id), body), 403, 'organizer_only')
    await failure(await outsider.post(reschedulePath(event.id), body), 404, 'event_not_found')
    await failure(await anonymous.post(reschedulePath(event.id), body), 401, 'unauthenticated')
    await failure(
      await organizer.post(reschedulePath('00000000-0000-4000-8000-000000000000'), body),
      404,
      'event_not_found',
    )

    const row = await eventSchedule(event.id)
    expect(row?.starts_at).toBe(event.startsAt)
    expect(row?.invitation_deadline).toBe(event.deadline)
  })

  it('rejects cancelled, drawn, drawing, and archived events', async () => {
    const suffix = crypto.randomUUID()
    const organizer = await signIn(`reschedule-life-org-${suffix}@example.com`, 'Life Org')
    const first = await signIn(`reschedule-life-first-${suffix}@example.com`, 'Life First')
    const second = await signIn(`reschedule-life-second-${suffix}@example.com`, 'Life Second')
    const third = await signIn(`reschedule-life-third-${suffix}@example.com`, 'Life Third')
    const body = {
      timezone: 'UTC',
      startsAtLocal: '2031-01-10T19:00',
      deadlineLocal: '2031-01-05T12:00',
    }

    const cancelledEvent = await createEvent(organizer)
    expect((await organizer.post(`/api/events/${cancelledEvent.id}/cancel`)).status).toBe(200)
    await failure(
      await organizer.post(reschedulePath(cancelledEvent.id), body),
      409,
      'event_cancelled',
    )

    const drawnEvent = await createEvent(organizer)
    await joinEvent(organizer, drawnEvent.id, first)
    await joinEvent(organizer, drawnEvent.id, second)
    await joinEvent(organizer, drawnEvent.id, third)
    expect((await organizer.post(`/api/events/${drawnEvent.id}/draw`)).status).toBe(201)
    await failure(
      await organizer.post(reschedulePath(drawnEvent.id), body),
      409,
      'reschedule_closed',
    )

    const drawingEvent = await createEvent(organizer)
    await testEnv.DB.prepare("UPDATE events SET status = 'drawing' WHERE id = ?")
      .bind(drawingEvent.id)
      .run()
    await failure(
      await organizer.post(reschedulePath(drawingEvent.id), body),
      409,
      'reschedule_closed',
    )

    const archivedEvent = await createEvent(organizer)
    await testEnv.DB.prepare("UPDATE events SET status = 'archived' WHERE id = ?")
      .bind(archivedEvent.id)
      .run()
    await failure(
      await organizer.post(reschedulePath(archivedEvent.id), body),
      410,
      'event_archived',
    )
  })

  it('validates start, deadline, timezone, and daylight-saving gaps without changing the event', async () => {
    const organizer = await signIn(
      `reschedule-valid-org-${crypto.randomUUID()}@example.com`,
      'Valid Org',
    )
    const event = await createEvent(organizer)

    const pastStart = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2020-12-24T20:00',
      deadlineLocal: '2020-12-20T20:00',
    })
    const pastStartProblem = await failure(pastStart, 400, 'starts_at_in_past')
    expect(pastStartProblem.fields?.startsAtLocal).toBeTruthy()

    const pastDeadline = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2031-12-24T20:00',
      deadlineLocal: '2020-12-20T20:00',
    })
    const pastDeadlineProblem = await failure(pastDeadline, 400, 'deadline_in_past')
    expect(pastDeadlineProblem.fields?.deadlineLocal).toBeTruthy()

    const afterEvent = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2031-12-24T20:00',
      deadlineLocal: '2031-12-25T20:00',
    })
    const afterEventProblem = await failure(afterEvent, 400, 'deadline_after_event')
    expect(afterEventProblem.fields?.deadlineLocal).toBeTruthy()

    await failure(
      await organizer.post(reschedulePath(event.id), {
        timezone: 'Mars/Olympus',
        startsAtLocal: '2031-12-24T20:00',
        deadlineLocal: '2031-12-20T20:00',
      }),
      400,
      'invalid_datetime',
    )

    await failure(
      await organizer.post(reschedulePath(event.id), {
        timezone: 'America/New_York',
        startsAtLocal: '2030-03-10T02:30',
        deadlineLocal: '2030-03-09T10:00',
      }),
      400,
      'invalid_datetime',
    )

    const malformed = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2030-12-24 20:00',
      deadlineLocal: '',
    })
    const malformedProblem = await failure(malformed, 400, 'validation_failed')
    expect(malformedProblem.fields?.startsAtLocal).toBeTruthy()
    expect(malformedProblem.fields?.deadlineLocal).toBeTruthy()

    const row = await eventSchedule(event.id)
    expect(row?.starts_at).toBe(event.startsAt)
    expect(row?.invitation_deadline).toBe(event.deadline)
    expect(row?.timezone).toBe('UTC')
  })

  it('allows moving the start while keeping an unchanged past deadline', async () => {
    const organizer = await signIn(
      `reschedule-past-deadline-${crypto.randomUUID()}@example.com`,
      'Past Deadline Org',
    )
    const event = await createEvent(organizer)
    await testEnv.DB.prepare('UPDATE events SET invitation_deadline = ? WHERE id = ?')
      .bind('2026-01-01T12:00:00.000Z', event.id)
      .run()

    const response = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2030-12-25T20:00',
      deadlineLocal: '2026-01-01T12:00',
    })

    expect(response.status).toBe(200)
    const payload = (await response.json()) as { event: EventDetail }
    expect(payload.event.startsAt).toBe('2030-12-25T20:00:00.000Z')
    expect(payload.event.deadline).toBe('2026-01-01T12:00:00.000Z')
  })

  it('is a no-op when the submitted schedule equals the current schedule', async () => {
    const organizer = await signIn(`reschedule-noop-${crypto.randomUUID()}@example.com`, 'Noop Org')
    const event = await createEvent(organizer)
    const before = await eventSchedule(event.id)

    const response = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2030-12-24T20:00',
      deadlineLocal: '2030-12-20T20:00',
    })

    expect(response.status).toBe(200)
    const payload = (await response.json()) as { event: EventDetail }
    expect(payload.event.startsAt).toBe(event.startsAt)
    expect(payload.event.deadline).toBe(event.deadline)
    expect((await eventSchedule(event.id))?.updated_at).toBe(before?.updated_at)
  })

  it('syncs pending personal and open invitations to the new deadline, reviving expired-by-time links', async () => {
    const suffix = crypto.randomUUID()
    const organizer = await signIn(`reschedule-sync-org-${suffix}@example.com`, 'Sync Org')
    const invitee = await signIn(`reschedule-sync-guest-${suffix}@example.com`, 'Sync Guest')
    const event = await createEvent(organizer)
    const personal = await createInvite(organizer, event.id)
    const open = await createInvite(organizer, event.id, '', 'open')

    await expireDeadline(event.id)
    await testEnv.DB.prepare('UPDATE invitations SET expires_at = ? WHERE event_id = ?')
      .bind(new Date(Date.now() - 60_000).toISOString(), event.id)
      .run()

    const previewBefore = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${personal.token}`),
    )
    expect(previewBefore.status).toBe('expired')

    const detailBefore = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(detailBefore.event.permissions.canInvite).toBe(false)
    expect(detailBefore.event.drawReadiness.deadlinePassed).toBe(true)

    const newDeadline = '2031-01-05T12:00:00.000Z'
    const response = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2031-01-10T19:00',
      deadlineLocal: '2031-01-05T12:00',
    })
    expect(response.status).toBe(200)
    const payload = (await response.json()) as { event: EventDetail }
    expect(payload.event.permissions.canInvite).toBe(true)
    expect(payload.event.drawReadiness.deadlinePassed).toBe(false)

    const personalRow = await invitationRow(personal.invitation.id)
    expect(personalRow?.expires_at).toBe(newDeadline)
    expect(personalRow?.revoked_at).toBeNull()
    expect(personalRow?.consumed_at).toBeNull()

    const openRow = await invitationRow(open.invitation.id)
    expect(openRow?.expires_at).toBe(newDeadline)

    const previewAfter = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${personal.token}`),
    )
    expect(previewAfter.status).toBe('open')

    const accepted = await invitee.post(`/api/invitations/${personal.token}/accept`, {})
    expect(accepted.status).toBe(200)
  })

  it('never changes consumed or revoked invitations', async () => {
    const suffix = crypto.randomUUID()
    const organizer = await signIn(`reschedule-term-org-${suffix}@example.com`, 'Term Org')
    const member = await signIn(`reschedule-term-member-${suffix}@example.com`, 'Term Member')
    const event = await createEvent(organizer)
    const originalDeadline = event.deadline

    const consumed = await createInvite(organizer, event.id)
    expect((await member.post(`/api/invitations/${consumed.token}/accept`, {})).status).toBe(200)

    const revoked = await createInvite(organizer, event.id)
    expect(
      (await organizer.delete(`/api/events/${event.id}/invitations/${revoked.invitation.id}`))
        .status,
    ).toBe(204)

    const pending = await createInvite(organizer, event.id)
    const consumedBefore = await invitationRow(consumed.invitation.id)
    const revokedBefore = await invitationRow(revoked.invitation.id)
    expect(consumedBefore?.expires_at).toBe(originalDeadline)
    expect(revokedBefore?.expires_at).toBe(originalDeadline)

    const response = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2031-01-10T19:00',
      deadlineLocal: '2031-01-05T12:00',
    })
    expect(response.status).toBe(200)

    const consumedAfter = await invitationRow(consumed.invitation.id)
    const revokedAfter = await invitationRow(revoked.invitation.id)
    expect(consumedAfter?.expires_at).toBe(consumedBefore?.expires_at)
    expect(revokedAfter?.expires_at).toBe(revokedBefore?.expires_at)
    expect((await invitationRow(pending.invitation.id))?.expires_at).toBe(
      '2031-01-05T12:00:00.000Z',
    )
  })

  it('shortens active invitations when the deadline moves earlier', async () => {
    const suffix = crypto.randomUUID()
    const organizer = await signIn(`reschedule-short-org-${suffix}@example.com`, 'Short Org')
    const invitee = await signIn(`reschedule-short-guest-${suffix}@example.com`, 'Short Guest')
    const event = await createEvent(organizer)
    const invitation = await createInvite(organizer, event.id)

    const response = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2030-12-24T20:00',
      deadlineLocal: '2030-12-10T20:00',
    })
    expect(response.status).toBe(200)
    expect((await invitationRow(invitation.invitation.id))?.expires_at).toBe(
      '2030-12-10T20:00:00.000Z',
    )

    // Simulate the new, earlier deadline passing: the link is no longer usable.
    const past = new Date(Date.now() - 60_000).toISOString()
    await testEnv.DB.prepare('UPDATE events SET invitation_deadline = ? WHERE id = ?')
      .bind(past, event.id)
      .run()
    await testEnv.DB.prepare('UPDATE invitations SET expires_at = ? WHERE id = ?')
      .bind(past, invitation.invitation.id)
      .run()

    const preview = await getJson<InvitationPreview>(
      await invitee.get(`/api/invitations/${invitation.token}`),
    )
    expect(preview.status).toBe('expired')
    await failure(
      await invitee.post(`/api/invitations/${invitation.token}/accept`, {}),
      410,
      'invitation_expired',
    )
  })

  it('derives the invitation expiry from the event row at insert time', async () => {
    const organizer = await signIn(
      `reschedule-derive-${crypto.randomUUID()}@example.com`,
      'Derive Org',
    )
    const event = await createEvent(organizer)
    await testEnv.DB.prepare('UPDATE events SET invitation_deadline = ? WHERE id = ?')
      .bind('2030-12-21T15:00:00.000Z', event.id)
      .run()

    const inserted = await insertInvitation(testEnv.DB, {
      id: crypto.randomUUID(),
      eventId: event.id,
      tokenHash: `hash-${crypto.randomUUID()}`,
      kind: 'personal',
      email: null,
      createdBy: organizer.user.id,
      now: new Date().toISOString(),
      emailIdempotencyKey: `invitation:${crypto.randomUUID()}`,
    })
    expect(inserted).toBe(1)

    const row = await testEnv.DB.prepare(
      'SELECT expires_at FROM invitations WHERE event_id = ? ORDER BY created_at DESC LIMIT 1',
    )
      .bind(event.id)
      .first<{ expires_at: string }>()
    expect(row?.expires_at).toBe('2030-12-21T15:00:00.000Z')
  })

  it('sends no email and leaves outboxes and invitation email metadata untouched', async () => {
    const suffix = crypto.randomUUID()
    const organizer = await signIn(`reschedule-mail-org-${suffix}@example.com`, 'Mail Org')
    const guest = await signIn(`reschedule-mail-guest-${suffix}@example.com`, 'Mail Guest')
    const event = await createEvent(organizer)
    const joined = await joinEvent(organizer, event.id, guest)
    const invitation = await createInvite(organizer, event.id)
    const invitationBefore = await invitationRow(invitation.invitation.id)

    // With email transport absent, the removal notice stays pending.
    expect(
      (await organizer.delete(`/api/events/${event.id}/participants/${joined.participantId}`))
        .status,
    ).toBe(204)
    const noticeBefore = await testEnv.DB.prepare(
      `SELECT status, attempts, last_attempt_at
         FROM notification_email_deliveries WHERE event_id = ?`,
    )
      .bind(event.id)
      .first<{ status: string; attempts: number; last_attempt_at: string | null }>()
    expect(noticeBefore).toEqual({ status: 'pending', attempts: 0, last_attempt_at: null })
    expect(await countEventRows('assignment_email_deliveries', event.id)).toBe(0)

    const originalEmail = testEnv.EMAIL
    const originalSender = testEnv.EMAIL_FROM
    const fake = new CountingFmail()
    try {
      testEnv.EMAIL = fake
      testEnv.EMAIL_FROM = 'noreply@example.com'

      const response = await organizer.post(reschedulePath(event.id), {
        timezone: 'UTC',
        startsAtLocal: '2031-01-10T19:00',
        deadlineLocal: '2031-01-05T12:00',
      })
      expect(response.status).toBe(200)
      expect(fake.calls).toBe(0)
    } finally {
      testEnv.EMAIL = originalEmail
      testEnv.EMAIL_FROM = originalSender
    }

    const noticeAfter = await testEnv.DB.prepare(
      `SELECT status, attempts, last_attempt_at
         FROM notification_email_deliveries WHERE event_id = ?`,
    )
      .bind(event.id)
      .first<{ status: string; attempts: number; last_attempt_at: string | null }>()
    expect(noticeAfter).toEqual(noticeBefore)
    expect(await countEventRows('notification_email_deliveries', event.id)).toBe(1)
    expect(await countEventRows('assignment_email_deliveries', event.id)).toBe(0)
    const invitationAfter = await invitationRow(invitation.invitation.id)
    expect(invitationAfter?.email_status).toBe(invitationBefore?.email_status)
    expect(invitationAfter?.email_last_attempt_at).toBe(invitationBefore?.email_last_attempt_at)
    expect(invitationAfter?.email_attempts).toBe(invitationBefore?.email_attempts)
    expect(invitationAfter?.email_idempotency_key).toBe(invitationBefore?.email_idempotency_key)
    expect(invitationAfter?.expires_at).toBe('2031-01-05T12:00:00.000Z')
  })

  it('moves the retention anchor and archives the rescheduled dates', async () => {
    const suffix = crypto.randomUUID()
    const organizer = await signIn(`reschedule-ret-org-${suffix}@example.com`, 'Retention Org')
    const event = await createEvent(organizer)
    const rescheduledStart = '2030-12-30T20:00:00.000Z'
    const rescheduledDeadline = '2030-12-26T20:00:00.000Z'

    const response = await organizer.post(reschedulePath(event.id), {
      timezone: 'UTC',
      startsAtLocal: '2030-12-30T20:00',
      deadlineLocal: '2030-12-26T20:00',
    })
    expect(response.status).toBe(200)
    const invitation = await createInvite(organizer, event.id)

    const early = await runRetention(retentionEnv(), new Date())
    expect(early.skipped).toBeNull()
    const stillVisible = await eventSchedule(event.id)
    expect(stillVisible?.starts_at).toBe(rescheduledStart)
    expect(stillVisible?.invitation_deadline).toBe(rescheduledDeadline)

    // Run the retention job as if the 90-day window after the new start had passed.
    const report = await runRetention(retentionEnv(), new Date('2031-06-02T00:00:00.000Z'))
    expect(report.archived).toBeGreaterThanOrEqual(1)

    const row = await testEnv.DB.prepare('SELECT archive_key FROM events WHERE id = ?')
      .bind(event.id)
      .first<{ archive_key: string }>()
    const object = await testEnv.ARCHIVE.get(row?.archive_key as string, {
      ssecKey: testEnv.ARCHIVE_SSEC_KEY,
    })
    const snapshot = JSON.parse(await (object as R2ObjectBody).text()) as {
      event: { startsAt: string; invitationDeadline: string }
      invitations: Array<{ id: string; expiresAt: string }>
    }
    expect(snapshot.event.startsAt).toBe(rescheduledStart)
    expect(snapshot.event.invitationDeadline).toBe(rescheduledDeadline)
    expect(
      snapshot.invitations.find((item) => item.id === invitation.invitation.id)?.expiresAt,
    ).toBe(rescheduledDeadline)
  })

  it('rate limits repeated reschedules per organizer', async () => {
    const organizer = await signIn(
      `reschedule-limit-${crypto.randomUUID()}@example.com`,
      'Limit Org',
    )
    const event = await createEvent(organizer)
    const body = {
      timezone: 'UTC',
      startsAtLocal: '2031-01-10T19:00',
      deadlineLocal: '2031-01-05T12:00',
    }

    for (let attempt = 0; attempt < RATE_LIMITS.rescheduleEvent.limit; attempt += 1) {
      const response = await organizer.post(reschedulePath(event.id), body)
      expect(response.status).toBe(200)
    }

    const blocked = await organizer.post(reschedulePath(event.id), body)
    await failure(blocked, 429, 'rate_limited')
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  it('keeps invitation expiry consistent when a reschedule races invitation creation', async () => {
    const organizer = await signIn(
      `reschedule-race-invite-${crypto.randomUUID()}@example.com`,
      'Race Invite Org',
    )
    const event = await createEvent(organizer)
    const newDeadline = '2031-01-05T12:00:00.000Z'

    const [rescheduleResponse, inviteResponse] = await Promise.all([
      organizer.post(reschedulePath(event.id), {
        timezone: 'UTC',
        startsAtLocal: '2031-01-10T19:00',
        deadlineLocal: '2031-01-05T12:00',
      }),
      organizer.post(`/api/events/${event.id}/invitations`, { email: '' }),
    ])

    expect(rescheduleResponse.status).toBe(200)
    expect(inviteResponse.status).toBe(201)

    const row = await eventSchedule(event.id)
    expect(row?.invitation_deadline).toBe(newDeadline)
    const invitations = await testEnv.DB.prepare(
      `SELECT expires_at FROM invitations
        WHERE event_id = ? AND consumed_at IS NULL AND revoked_at IS NULL`,
    )
      .bind(event.id)
      .all<{ expires_at: string }>()
    expect(invitations.results).toHaveLength(1)
    expect(invitations.results[0]?.expires_at).toBe(newDeadline)
  })

  it('leaves no partial state when a reschedule races cancellation', async () => {
    const organizer = await signIn(
      `reschedule-race-cancel-${crypto.randomUUID()}@example.com`,
      'Race Cancel Org',
    )
    const event = await createEvent(organizer)
    const newDeadline = '2031-01-05T12:00:00.000Z'

    const [rescheduleResponse, cancelResponse] = await Promise.all([
      organizer.post(reschedulePath(event.id), {
        timezone: 'UTC',
        startsAtLocal: '2031-01-10T19:00',
        deadlineLocal: '2031-01-05T12:00',
      }),
      organizer.post(`/api/events/${event.id}/cancel`),
    ])

    expect(cancelResponse.status).toBe(200)
    expect([200, 409]).toContain(rescheduleResponse.status)
    const row = await eventSchedule(event.id)
    expect(row?.invitation_deadline).toBe(
      rescheduleResponse.status === 200 ? newDeadline : event.deadline,
    )
  })
})
