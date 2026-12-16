import type { EventBudget } from '../../shared/types'

export interface EventBudgetRow {
  event_id: string
  currency: 'BRL'
  min_minor: number
  max_minor: number
  created_at: string
  updated_at: string
}

export const toEventBudget = (row: EventBudgetRow | null): EventBudget | null =>
  row
    ? {
        currency: row.currency,
        minMinor: row.min_minor,
        maxMinor: row.max_minor,
      }
    : null

export const findEventBudget = async (
  db: D1Database,
  eventId: string,
): Promise<EventBudgetRow | null> =>
  db.prepare('SELECT * FROM event_budgets WHERE event_id = ?').bind(eventId).first<EventBudgetRow>()

/** Only accepted participants' hints are visible to the event. */
export const listWishlistsForEvent = async (
  db: D1Database,
  eventId: string,
): Promise<Map<string, string>> => {
  const result = await db
    .prepare(
      `SELECT w.participant_id, w.content
       FROM participant_wishlists w
       JOIN participants p ON p.id = w.participant_id
       WHERE p.event_id = ? AND p.status = 'accepted'`,
    )
    .bind(eventId)
    .all<{ participant_id: string; content: string }>()

  return new Map(result.results.map((row) => [row.participant_id, row.content]))
}

export const saveParticipantWishlist = async (
  db: D1Database,
  input: { participantId: string; content: string | null; now: string },
): Promise<void> => {
  if (input.content === null) {
    await db
      .prepare('DELETE FROM participant_wishlists WHERE participant_id = ?')
      .bind(input.participantId)
      .run()
    return
  }

  await db
    .prepare(
      `INSERT INTO participant_wishlists (participant_id, content, created_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (participant_id) DO UPDATE SET
         content = excluded.content,
         updated_at = excluded.updated_at`,
    )
    .bind(input.participantId, input.content, input.now, input.now)
    .run()
}
