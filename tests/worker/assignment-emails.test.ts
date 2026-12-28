import { describe, expect, it } from 'vitest'

import type { AssignmentEmailSummary, EventDetail } from '../../shared/types'
import { purgeEvent } from '../../worker/data/events'
import {
  deliverDueAssignmentEmails,
  retryEventAssignmentEmails,
} from '../../worker/email/assignment-delivery'
import type {
  FmailWorkerBinding,
  SendEmailRequest,
  SendEmailResult,
} from '../../worker/email/fmail-contract'
import { createEmailTransport } from '../../worker/email/port'
import type { Env } from '../../worker/env'
import { testEnv } from './setup'
import { createEvent, expireDeadline, failure, getJson, joinEvent, signIn } from './helpers'

const sentResult = (overrides: Partial<SendEmailResult> = {}): SendEmailResult => ({
  sendId: 'send-1',
  status: 'SENT',
  broker: 'aws-ses',
  providerMessageId: 'provider-1',
  requestId: 'request-1',
  duplicate: false,
  ...overrides,
})

const resultWithStatus = (status: SendEmailResult['status']): SendEmailResult => ({
  sendId: status === 'SENT' ? 'send-1' : null,
  status,
  broker: status === 'SENT' ? 'aws-ses' : null,
  requestId: 'request-1',
  duplicate: false,
  ...(status === 'SENT' ? {} : { errorCode: 'PROVIDER_UNAVAILABLE' }),
})

class FakeFmail implements FmailWorkerBinding {
  readonly calls: SendEmailRequest[] = []
  private readonly queued: Array<SendEmailResult | Error>

  constructor(...queued: Array<SendEmailResult | Error>) {
    this.queued = queued
  }

  async sendEmail(input: SendEmailRequest): Promise<SendEmailResult> {
    this.calls.push(input)
    const next = this.queued.shift()
    if (next instanceof Error) throw next
    return next ?? sentResult()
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

const setupDrawnEvent = async () => {
  const suffix = crypto.randomUUID()
  const organizer = await signIn(`mail-organizer-${suffix}@example.com`, 'Mail Organizer')
  const first = await signIn(`mail-first-${suffix}@example.com`, 'Mail First')
  const second = await signIn(`mail-second-${suffix}@example.com`, 'Mail Second')
  const third = await signIn(`mail-third-${suffix}@example.com`, 'Mail Third')
  const event = await createEvent(organizer)
  await joinEvent(organizer, event.id, first)
  await joinEvent(organizer, event.id, second)
  await joinEvent(organizer, event.id, third)
  await expireDeadline(event.id)
  const draw = await organizer.post(`/api/events/${event.id}/draw`)
  expect(draw.status).toBe(201)
  const confirm = await organizer.post(`/api/events/${event.id}/confirm`, {})
  expect(confirm.status).toBe(200)
  return { organizer, first, second, event }
}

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

const recipientMap = async (eventId: string) => {
  const result = await testEnv.DB.prepare(
    `SELECT giver_user.email AS giver_email,
            giver_user.name AS giver_name,
            receiver_user.name AS receiver_name
     FROM assignments a
     JOIN participants giver ON giver.id = a.giver_participant_id
     JOIN users giver_user ON giver_user.id = giver.user_id
     JOIN participants receiver ON receiver.id = a.receiver_participant_id
     JOIN users receiver_user ON receiver_user.id = receiver.user_id
     WHERE a.event_id = ?`,
  )
    .bind(eventId)
    .all<{ giver_email: string; giver_name: string; receiver_name: string }>()
  return new Map(result.results.map((row) => [row.giver_email, row]))
}

describe('assignment email deliveries', () => {
  it('creates one pending outbox row per assignment with stable idempotency keys', async () => {
    const { event, organizer, first } = await setupDrawnEvent()
    const rows = await deliveriesFor(event.id)

    expect(rows).toHaveLength(4)
    expect(new Set(rows.map((row) => row.assignment_id)).size).toBe(4)
    expect(new Set(rows.map((row) => row.idempotency_key)).size).toBe(4)
    for (const row of rows) {
      expect(row.status).toBe('pending')
      expect(row.idempotency_key).toBe(`assignment-email:${row.assignment_id}:1`)
      expect(row.attempt_number).toBe(1)
      expect(row.attempts).toBe(0)
    }

    const organizerDetail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(organizerDetail.event.assignmentEmails).toEqual({
      total: 4,
      pending: 4,
      sent: 0,
      failed: 0,
      unknown: 0,
    })

    const participantDetail = await getJson<{ event: EventDetail }>(
      await first.get(`/api/events/${event.id}`),
    )
    expect(participantDetail.event.assignmentEmails).toBeNull()
  })

  it('sends each participant only their own assigned recipient via branded HTML FMail RPC', async () => {
    const { event, organizer } = await setupDrawnEvent()
    const recipients = await recipientMap(event.id)
    const binding = new FakeFmail()
    const report = await deliverDueAssignmentEmails(envWith(binding), {
      now: new Date(),
      eventId: event.id,
    })

    expect(report).toMatchObject({ attempted: 4, sent: 4, pending: 0, failed: 0, unknown: 0 })
    expect(binding.calls).toHaveLength(4)

    for (const call of binding.calls) {
      const expected = recipients.get(call.to)
      expect(expected).toBeTruthy()
      expect(call.contentType).toBe('text/html')
      expect(call.from).toBe('noreply@example.com')
      expect(call.fromDisplayName).toBe('Amigo Secreto')
      expect(call.subject).not.toContain(expected?.receiver_name ?? '')
      expect(call.content).toContain(`Olá, <strong>${expected?.giver_name}</strong>!`)
      expect(call.content).toContain(expected?.receiver_name ?? '')
      expect(call.content).toContain(`/events/${event.id}`)
      expect(call.idempotencyKey).toMatch(/^assignment-email:[0-9a-f-]+:1$/)
    }
    expect(new Set(binding.calls.map((call) => call.idempotencyKey)).size).toBe(4)

    const detail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    const summary = detail.event.assignmentEmails as AssignmentEmailSummary
    expect(summary.sent).toBe(4)
    expect(summary.total).toBe(4)
    expect((await deliveriesFor(event.id)).every((row) => row.status === 'sent')).toBe(true)

    const secondRun = await deliverDueAssignmentEmails(envWith(binding), {
      now: new Date(),
      eventId: event.id,
    })
    expect(secondRun.attempted).toBe(0)
    expect(binding.calls).toHaveLength(4)
  })

  it('retries PENDING deliveries with the same key, and does not send without config', async () => {
    const { event } = await setupDrawnEvent()
    const pendingBinding = new FakeFmail(
      resultWithStatus('PENDING'),
      resultWithStatus('PENDING'),
      resultWithStatus('PENDING'),
      resultWithStatus('PENDING'),
    )
    const now = new Date()
    const firstRun = await deliverDueAssignmentEmails(envWith(pendingBinding), {
      now,
      eventId: event.id,
    })
    expect(firstRun).toMatchObject({ attempted: 4, pending: 4, sent: 0 })

    const afterPending = await deliveriesFor(event.id)
    expect(afterPending.every((row) => row.status === 'pending')).toBe(true)
    expect(afterPending.every((row) => row.next_attempt_at !== null)).toBe(true)

    const later = new Date(now.getTime() + 2 * 60 * 1000)
    const sentBinding = new FakeFmail()
    const secondRun = await deliverDueAssignmentEmails(envWith(sentBinding), {
      now: later,
      eventId: event.id,
    })
    expect(secondRun).toMatchObject({ attempted: 4, sent: 4 })
    expect(sentBinding.calls.map((call) => call.idempotencyKey).sort()).toEqual(
      pendingBinding.calls.map((call) => call.idempotencyKey).sort(),
    )

    const noConfigBinding = new FakeFmail()
    const noConfigRun = await deliverDueAssignmentEmails(envWith(noConfigBinding, ''), {
      now: new Date(),
      eventId: event.id,
    })
    expect(noConfigRun.attempted).toBe(0)
    expect(noConfigBinding.calls).toHaveLength(0)
  })

  it('retries transport failures with the same key', async () => {
    const { event } = await setupDrawnEvent()
    const transportErrorBinding = new FakeFmail(
      new Error('network down'),
      new Error('network down'),
      new Error('network down'),
      new Error('network down'),
    )
    const now = new Date()
    const firstRun = await deliverDueAssignmentEmails(envWith(transportErrorBinding), {
      now,
      eventId: event.id,
    })
    expect(firstRun).toMatchObject({ attempted: 4, pending: 4, failed: 0, unknown: 0 })
    const rows = await deliveriesFor(event.id)
    expect(rows.every((row) => row.status === 'pending')).toBe(true)
    expect(rows.every((row) => row.last_error_code === 'TRANSPORT_ERROR')).toBe(true)

    const later = new Date(now.getTime() + 2 * 60 * 1000)
    const successBinding = new FakeFmail()
    const secondRun = await deliverDueAssignmentEmails(envWith(successBinding), {
      now: later,
      eventId: event.id,
    })
    expect(secondRun.sent).toBe(4)
    expect(successBinding.calls.map((call) => call.idempotencyKey).sort()).toEqual(
      transportErrorBinding.calls.map((call) => call.idempotencyKey).sort(),
    )
  })

  it('uses new keys for failed/error retries and the same key for unknown deliveries', async () => {
    const { event } = await setupDrawnEvent()
    const firstBinding = new FakeFmail(
      resultWithStatus('UNKNOWN'),
      resultWithStatus('FAILED'),
      resultWithStatus('ERROR'),
      resultWithStatus('FAILED'),
    )
    const now = new Date()
    const firstRun = await deliverDueAssignmentEmails(envWith(firstBinding), {
      now,
      eventId: event.id,
    })
    expect(firstRun).toMatchObject({ attempted: 4, unknown: 1, failed: 3 })

    // Neither failed nor unknown rows are auto-retried.
    const autoRetry = await deliverDueAssignmentEmails(envWith(new FakeFmail()), {
      now: new Date(now.getTime() + 10 * 60 * 1000),
      eventId: event.id,
    })
    expect(autoRetry.attempted).toBe(0)

    const initialRows = await deliveriesFor(event.id)
    const rowsByEmail = new Map<string, DeliveryRow>()
    const addresses = await recipientMap(event.id)
    for (const call of firstBinding.calls) {
      const row = initialRows.find((item) => item.idempotency_key === call.idempotencyKey)
      expect(row).toBeTruthy()
      if (row) rowsByEmail.set(call.to, row)
      expect(addresses.get(call.to)).toBeTruthy()
    }

    const retryBinding = new FakeFmail()
    const summary = await retryEventAssignmentEmails(envWith(retryBinding), event.id, now)
    expect(summary).toMatchObject({ total: 4, sent: 4, pending: 0, failed: 0, unknown: 0 })
    expect(retryBinding.calls).toHaveLength(4)

    for (const row of initialRows) {
      const failedRow = row.status === 'failed'
      const retryCall = retryBinding.calls.find((call) => {
        const initial = rowsByEmail.get(call.to)
        return initial?.assignment_id === row.assignment_id
      })
      expect(retryCall).toBeTruthy()
      if (!retryCall) continue
      if (failedRow) {
        expect(retryCall.idempotencyKey).toBe(`assignment-email:${row.assignment_id}:2`)
      } else {
        expect(retryCall.idempotencyKey).toBe(row.idempotency_key)
      }
    }
    const finalRows = await deliveriesFor(event.id)
    expect(finalRows.every((row) => row.status === 'sent')).toBe(true)
    expect(finalRows.filter((row) => row.attempt_number === 2)).toHaveLength(3)
  })

  it('enforces organizer authorization and configuration on the retry endpoint', async () => {
    const { event, organizer, first, second } = await setupDrawnEvent()

    await failure(
      await first.post(`/api/events/${event.id}/assignment-emails/retry`),
      403,
      'organizer_only',
    )
    await failure(
      await second.post(`/api/events/${event.id}/assignment-emails/retry`),
      403,
      'organizer_only',
    )
    const outsider = await signIn(`mail-outsider-${crypto.randomUUID()}@example.com`, 'Outsider')
    await failure(
      await outsider.post(`/api/events/${event.id}/assignment-emails/retry`),
      404,
      'event_not_found',
    )
    await failure(
      await organizer.post(`/api/events/${event.id}/assignment-emails/retry`),
      503,
      'email_not_configured',
    )
  })

  it('sends branded HTML invitation emails through the FMail RPC binding', async () => {
    const binding = new FakeFmail(sentResult(), resultWithStatus('FAILED'))
    const transport = createEmailTransport(envWith(binding))
    expect(transport).not.toBeNull()
    if (!transport) return

    const sent = await transport.sendInvitation({
      idempotencyKey: 'invitation:invitation-1',
      to: 'friend@example.com',
      eventTitle: 'Natal 2030',
      organizerName: 'Olga',
      inviteUrl: 'http://localhost:8787/invite/token',
      deadline: '2030-12-20T20:00:00.000Z',
      timezone: 'America/Sao_Paulo',
    })
    expect(sent).toBe('sent')
    expect(binding.calls[0]).toMatchObject({
      idempotencyKey: 'invitation:invitation-1',
      from: 'noreply@example.com',
      fromDisplayName: 'Amigo Secreto',
      to: 'friend@example.com',
      contentType: 'text/html',
    })
    expect(binding.calls[0]?.content).toContain('http://localhost:8787/invite/token')

    const failed = await transport.sendInvitation({
      idempotencyKey: 'invitation:invitation-2',
      to: 'friend@example.com',
      eventTitle: 'Natal 2030',
      organizerName: 'Olga',
      inviteUrl: 'http://localhost:8787/invite/token',
      deadline: '2030-12-20T20:00:00.000Z',
      timezone: 'America/Sao_Paulo',
    })
    expect(failed).toBe('failed')
    expect(createEmailTransport(envWith(binding, ''))).toBeNull()
  })

  it('deletes delivery rows when purging an event', async () => {
    const { event } = await setupDrawnEvent()
    await purgeEvent(testEnv.DB, event.id)
    const remaining = await testEnv.DB.prepare(
      'SELECT COUNT(*) AS total FROM assignment_email_deliveries WHERE event_id = ?',
    )
      .bind(event.id)
      .first<{ total: number }>()
    expect(remaining?.total).toBe(0)
  })
})
