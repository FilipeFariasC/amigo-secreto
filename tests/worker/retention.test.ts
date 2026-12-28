import { describe, expect, it } from 'vitest'

import { runRetention } from '../../worker/archive/service'
import type { Env } from '../../worker/env'
import type { EventDetail } from '../../shared/types'
import { testEnv } from './setup'
import { createEvent, failure, getJson, joinEvent, setStartInPast, signIn } from './helpers'

const retentionEnv = (overrides: Partial<Env> = {}): Env =>
  ({
    DB: testEnv.DB,
    ARCHIVE: testEnv.ARCHIVE,
    APP_ENV: 'test',
    APP_ORIGIN: 'http://localhost:8787',
    ARCHIVE_ENABLED: 'true',
    ARCHIVE_SSEC_KEY: testEnv.ARCHIVE_SSEC_KEY,
    ...overrides,
  }) as Env

const eventRow = async (eventId: string) =>
  testEnv.DB.prepare('SELECT status, archived_at, archive_key FROM events WHERE id = ?')
    .bind(eventId)
    .first<{ status: string; archived_at: string | null; archive_key: string | null }>()

describe('retention: archive', () => {
  it('archives events older than 90 days with SSE-C and hides them', async () => {
    const organizer = await signIn(`archive-${crypto.randomUUID()}@example.com`, 'Archive Org')
    const guest = await signIn(`archive-guest-${crypto.randomUUID()}@example.com`, 'Archive Guest')
    const event = await createEvent(organizer, {
      budget: { minMinor: 5000, maxMinor: 10000 },
    })
    await joinEvent(organizer, event.id, guest)
    const wishlist = await guest.put(`/api/events/${event.id}/wishlist`, {
      content: 'Livro de receitas',
    })
    expect(wishlist.status).toBe(200)
    await setStartInPast(event.id, 100)

    const report = await runRetention(retentionEnv(), new Date())
    expect(report.skipped).toBeNull()
    expect(report.archived).toBeGreaterThanOrEqual(1)

    const row = await eventRow(event.id)
    expect(row?.status).toBe('archived')
    expect(row?.archived_at).toBeTruthy()
    expect(row?.archive_key).toBe(`events/${event.id}.json`)

    const object = await testEnv.ARCHIVE.get(row?.archive_key as string, {
      ssecKey: testEnv.ARCHIVE_SSEC_KEY,
    })
    expect(object).not.toBeNull()

    const snapshot = JSON.parse(await (object as R2ObjectBody).text()) as {
      schemaVersion: number
      budget: { currency: string; minMinor: number; maxMinor: number } | null
      event: { id: string; title: string; confirmedAt: string | null }
      participants: Array<{ name: string; wishlist: string | null }>
    }
    expect(snapshot.schemaVersion).toBe(4)
    expect(snapshot.event.id).toBe(event.id)
    expect(snapshot.event.confirmedAt).toBeNull()
    expect(snapshot.budget).toEqual({ currency: 'BRL', minMinor: 5000, maxMinor: 10000 })
    expect(snapshot.participants.length).toBeGreaterThanOrEqual(1)
    expect(snapshot.participants.find((p) => p.name === 'Archive Guest')?.wishlist).toBe(
      'Livro de receitas',
    )

    await failure(await organizer.get(`/api/events/${event.id}`), 410, 'event_archived')

    const list = await getJson<{ events: Array<{ id: string }> }>(
      await organizer.get('/api/events'),
    )
    expect(list.events.map((item) => item.id)).not.toContain(event.id)
  })

  it('keeps data visible when the SSE-C key is missing', async () => {
    const organizer = await signIn(`nokey-${crypto.randomUUID()}@example.com`, 'No Key Org')
    const event = await createEvent(organizer)
    await setStartInPast(event.id, 100)

    const report = await runRetention(retentionEnv({ ARCHIVE_SSEC_KEY: undefined }), new Date())
    expect(report.skipped).toBe('missing_key')
    expect(report.archived).toBe(0)

    const row = await eventRow(event.id)
    expect(row?.status).toBe('collecting')
    expect(row?.archived_at).toBeNull()

    const detail = await getJson<{ event: EventDetail }>(
      await organizer.get(`/api/events/${event.id}`),
    )
    expect(detail.event.id).toBe(event.id)
  })

  it('does nothing when archiving is disabled', async () => {
    const organizer = await signIn(`disabled-${crypto.randomUUID()}@example.com`, 'Disabled Org')
    const event = await createEvent(organizer)
    await setStartInPast(event.id, 100)

    const report = await runRetention(retentionEnv({ ARCHIVE_ENABLED: 'false' }), new Date())
    expect(report.skipped).toBe('disabled')

    const row = await eventRow(event.id)
    expect(row?.status).toBe('collecting')
  })

  it('leaves recent events alone', async () => {
    const organizer = await signIn(`recent-${crypto.randomUUID()}@example.com`, 'Recent Org')
    const event = await createEvent(organizer)
    await setStartInPast(event.id, 10)

    await runRetention(retentionEnv(), new Date())

    const row = await eventRow(event.id)
    expect(row?.status).toBe('collecting')
  })
})

describe('retention: purge', () => {
  it('deletes the archive object and live records after the archive period', async () => {
    const organizer = await signIn(`purge-${crypto.randomUUID()}@example.com`, 'Purge Org')
    const guest = await signIn(`purge-guest-${crypto.randomUUID()}@example.com`, 'Purge Guest')
    const event = await createEvent(organizer, {
      budget: { minMinor: 0, maxMinor: 5000 },
    })
    await joinEvent(organizer, event.id, guest)
    expect(
      (await guest.put(`/api/events/${event.id}/wishlist`, { content: 'Jogo de tabuleiro' }))
        .status,
    ).toBe(200)
    await setStartInPast(event.id, 100)

    await runRetention(retentionEnv(), new Date())
    const archived = await eventRow(event.id)
    expect(archived?.archive_key).toBeTruthy()

    await testEnv.DB.prepare('UPDATE events SET archived_at = ? WHERE id = ?')
      .bind(new Date(Date.now() - 200 * 24 * 60 * 60 * 1000).toISOString(), event.id)
      .run()

    const report = await runRetention(retentionEnv(), new Date())
    expect(report.purged).toBeGreaterThanOrEqual(1)

    expect(await eventRow(event.id)).toBeNull()

    const remainingBudget = await testEnv.DB.prepare(
      'SELECT COUNT(*) AS total FROM event_budgets WHERE event_id = ?',
    )
      .bind(event.id)
      .first<{ total: number }>()
    expect(remainingBudget?.total).toBe(0)

    const remainingWishlists = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS total FROM participant_wishlists
       WHERE participant_id NOT IN (SELECT id FROM participants)`,
    ).first<{ total: number }>()
    expect(remainingWishlists?.total).toBe(0)

    const object = await testEnv.ARCHIVE.get(archived?.archive_key as string, {
      ssecKey: testEnv.ARCHIVE_SSEC_KEY,
    })
    expect(object).toBeNull()

    await failure(await organizer.get(`/api/events/${event.id}`), 404, 'event_not_found')
  })
})
