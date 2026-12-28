import type { EventStatus } from '../../shared/types'
import { enqueueCancellationNotificationsStatement } from './notificationEmails'

export interface EventRow {
  id: string
  organizer_id: string
  title: string
  description: string | null
  location: string
  timezone: string
  starts_at: string
  invitation_deadline: string
  status: EventStatus
  reveal_to_organizer: number
  show_group_hints: number
  draw_started_at: string | null
  drawn_at: string | null
  confirmed_at: string | null
  cancelled_at: string | null
  archived_at: string | null
  archive_key: string | null
  created_at: string
  updated_at: string
}

export interface EventWithRole extends EventRow {
  viewer_role: 'organizer' | 'participant'
}

export interface NewEvent {
  id: string
  organizerId: string
  title: string
  description: string | null
  location: string
  timezone: string
  startsAt: string
  deadline: string
  revealToOrganizer: boolean
  showGroupHints: boolean
  budget: { minMinor: number; maxMinor: number } | null
  now: string
}

export const findEvent = async (db: D1Database, eventId: string): Promise<EventRow | null> =>
  db.prepare('SELECT * FROM events WHERE id = ?').bind(eventId).first<EventRow>()

export const listEventsForUser = async (
  db: D1Database,
  userId: string,
): Promise<EventWithRole[]> => {
  const result = await db
    .prepare(
      `SELECT e.*, p.role AS viewer_role
       FROM participants p
       JOIN events e ON e.id = p.event_id
       WHERE p.user_id = ? AND p.status = 'accepted' AND e.status <> 'archived'
       ORDER BY CASE
                  WHEN e.cancelled_at IS NOT NULL THEN 2
                  WHEN e.status = 'collecting' THEN 0
                  ELSE 1
                END,
                e.starts_at ASC`,
    )
    .bind(userId)
    .all<EventWithRole>()

  return result.results
}

const insertEventStatement = (db: D1Database, event: NewEvent): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO events
         (id, organizer_id, title, description, location, timezone, starts_at,
          invitation_deadline, status, reveal_to_organizer, show_group_hints,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'collecting', ?, ?, ?, ?)`,
    )
    .bind(
      event.id,
      event.organizerId,
      event.title,
      event.description,
      event.location,
      event.timezone,
      event.startsAt,
      event.deadline,
      event.revealToOrganizer ? 1 : 0,
      event.showGroupHints ? 1 : 0,
      event.now,
      event.now,
    )

/** Event, organizer membership, and optional gift budget are created atomically. */
export const createEvent = async (
  db: D1Database,
  event: NewEvent,
  organizerParticipantId: string,
): Promise<void> => {
  const organizerStatement = db
    .prepare(
      `INSERT INTO participants (id, event_id, user_id, role, status, joined_at)
       VALUES (?, ?, ?, 'organizer', 'accepted', ?)`,
    )
    .bind(organizerParticipantId, event.id, event.organizerId, event.now)

  const statements = [insertEventStatement(db, event), organizerStatement]
  if (event.budget) {
    statements.push(
      db
        .prepare(
          `INSERT INTO event_budgets
             (event_id, currency, min_minor, max_minor, created_at, updated_at)
           VALUES (?, 'BRL', ?, ?, ?, ?)`,
        )
        .bind(event.id, event.budget.minMinor, event.budget.maxMinor, event.now, event.now),
    )
  }

  await db.batch(statements)
}

export const claimForDraw = async (
  db: D1Database,
  eventId: string,
  now: string,
): Promise<number> => {
  const result = await db
    .prepare(
      `UPDATE events
       SET status = 'drawing', draw_started_at = ?, updated_at = ?
       WHERE id = ? AND status = 'collecting' AND cancelled_at IS NULL`,
    )
    .bind(now, now, eventId)
    .run()
  return result.meta?.changes ?? 0
}

export const releaseDrawClaim = async (
  db: D1Database,
  eventId: string,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `UPDATE events SET status = 'collecting', draw_started_at = NULL, updated_at = ?
       WHERE id = ? AND status = 'drawing'`,
    )
    .bind(now, eventId)
    .run()
}

export const markDrawnStatement = (
  db: D1Database,
  eventId: string,
  now: string,
): D1PreparedStatement =>
  db
    .prepare(
      `UPDATE events SET status = 'drawn', drawn_at = ?, draw_started_at = NULL, updated_at = ?
       WHERE id = ?`,
    )
    .bind(now, now, eventId)

export interface EventSettingsUpdate {
  revealToOrganizer?: boolean
  showGroupHints?: boolean
  budget?: { minMinor: number; maxMinor: number } | null
}

/**
 * Settings are only editable while collecting. The first statement touches the
 * event conditionally; subsequent budget statements repeat the same status
 * guard so a concurrent draw claim can never leave partial settings behind.
 */
export const updateEventSettings = async (
  db: D1Database,
  eventId: string,
  settings: EventSettingsUpdate,
  now: string,
): Promise<number> => {
  const reveal =
    settings.revealToOrganizer === undefined ? null : settings.revealToOrganizer ? 1 : 0
  const showHints = settings.showGroupHints === undefined ? null : settings.showGroupHints ? 1 : 0
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE events
         SET reveal_to_organizer = COALESCE(?, reveal_to_organizer),
             show_group_hints = COALESCE(?, show_group_hints),
             updated_at = ?
         WHERE id = ? AND status = 'collecting' AND cancelled_at IS NULL`,
      )
      .bind(reveal, showHints, now, eventId),
  ]

  if (settings.budget === null) {
    statements.push(
      db
        .prepare(
          `DELETE FROM event_budgets
           WHERE event_id = ?
             AND EXISTS (
               SELECT 1 FROM events
               WHERE id = ? AND status = 'collecting' AND cancelled_at IS NULL
             )`,
        )
        .bind(eventId, eventId),
    )
  } else if (settings.budget !== undefined) {
    statements.push(
      db
        .prepare(
          `INSERT INTO event_budgets
             (event_id, currency, min_minor, max_minor, created_at, updated_at)
           SELECT ?, 'BRL', ?, ?, ?, ?
           WHERE EXISTS (
             SELECT 1 FROM events
             WHERE id = ? AND status = 'collecting' AND cancelled_at IS NULL
           )
           ON CONFLICT (event_id) DO UPDATE SET
             currency = excluded.currency,
             min_minor = excluded.min_minor,
             max_minor = excluded.max_minor,
             updated_at = excluded.updated_at`,
        )
        .bind(eventId, settings.budget.minMinor, settings.budget.maxMinor, now, now, eventId),
    )
  }

  const results = await db.batch(statements)
  return results[0]?.meta?.changes ?? 0
}

export interface EventScheduleUpdate {
  timezone: string
  startsAt: string
  deadline: string
}

/**
 * Updates the schedule only while the event is collecting and not cancelled.
 * When the deadline changes, pending invitations (unconsumed, unrevoked) get
 * the new expiry in the same batch, including links already expired by time;
 * consumed and revoked rows keep their terminal state. The invitation
 * statement repeats the event guard so it cannot run when the event update was
 * rejected by a racing draw or cancellation.
 */
export const updateEventSchedule = async (
  db: D1Database,
  eventId: string,
  schedule: EventScheduleUpdate,
  now: string,
  options: { syncInvitations: boolean },
): Promise<number> => {
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE events
            SET timezone = ?, starts_at = ?, invitation_deadline = ?, updated_at = ?
          WHERE id = ? AND status = 'collecting' AND cancelled_at IS NULL`,
      )
      .bind(schedule.timezone, schedule.startsAt, schedule.deadline, now, eventId),
  ]

  if (options.syncInvitations) {
    statements.push(
      db
        .prepare(
          `UPDATE invitations
              SET expires_at = ?
            WHERE event_id = ?
              AND consumed_at IS NULL
              AND revoked_at IS NULL
              AND EXISTS (
                SELECT 1 FROM events
                 WHERE id = ?
                   AND status = 'collecting'
                   AND cancelled_at IS NULL
                   AND invitation_deadline = ?
              )`,
        )
        .bind(schedule.deadline, eventId, eventId, schedule.deadline),
    )
  }

  const results = await db.batch(statements)
  return results[0]?.meta?.changes ?? 0
}

export const markEventCancelled = async (
  db: D1Database,
  eventId: string,
  now: string,
): Promise<number> => {
  // Only the first request transitions the event; repeating it is a no-op, so
  // cancellation notifications are queued exactly once. Every pending
  // assignment email is made non-deliverable in the same batch so no
  // assignment result is sent after cancellation.
  const results = await db.batch([
    db
      .prepare(
        `UPDATE events
         SET cancelled_at = ?, updated_at = ?
         WHERE id = ? AND cancelled_at IS NULL AND status <> 'archived'`,
      )
      .bind(now, now, eventId),
    db
      .prepare(
        `UPDATE assignment_email_deliveries
         SET status = 'failed', last_error_code = 'EVENT_CANCELLED',
             next_attempt_at = NULL, updated_at = ?
         WHERE event_id = ? AND status = 'pending'
           AND EXISTS (SELECT 1 FROM events WHERE id = ? AND cancelled_at = ?)`,
      )
      .bind(now, eventId, eventId, now),
    enqueueCancellationNotificationsStatement(db, {
      eventId,
      cancelledAt: now,
      now,
    }),
  ])
  return results[0]?.meta?.changes ?? 0
}

export const eventsReadyToArchive = async (
  db: D1Database,
  cutoff: string,
  limit: number,
): Promise<EventRow[]> => {
  const result = await db
    .prepare(
      `SELECT * FROM events
       WHERE archived_at IS NULL AND starts_at <= ?
       ORDER BY starts_at ASC
       LIMIT ?`,
    )
    .bind(cutoff, limit)
    .all<EventRow>()
  return result.results
}

export const eventsReadyToPurge = async (
  db: D1Database,
  cutoff: string,
  limit: number,
): Promise<EventRow[]> => {
  const result = await db
    .prepare(
      `SELECT * FROM events
       WHERE archived_at IS NOT NULL AND archived_at <= ?
       ORDER BY archived_at ASC
       LIMIT ?`,
    )
    .bind(cutoff, limit)
    .all<EventRow>()
  return result.results
}

export const markArchived = async (
  db: D1Database,
  eventId: string,
  archiveKey: string,
  now: string,
): Promise<void> => {
  await db
    .prepare(
      `UPDATE events
       SET status = 'archived', archived_at = ?, archive_key = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(now, archiveKey, now, eventId)
    .run()
}

export const purgeEvent = async (db: D1Database, eventId: string): Promise<void> => {
  await db.batch([
    db.prepare('DELETE FROM notification_email_deliveries WHERE event_id = ?').bind(eventId),
    db.prepare('DELETE FROM assignment_email_deliveries WHERE event_id = ?').bind(eventId),
    db.prepare('DELETE FROM assignments WHERE event_id = ?').bind(eventId),
    db.prepare('DELETE FROM draw_revisions WHERE event_id = ?').bind(eventId),
    db.prepare('DELETE FROM draws WHERE event_id = ?').bind(eventId),
    db.prepare('DELETE FROM invitations WHERE event_id = ?').bind(eventId),
    db
      .prepare(
        `DELETE FROM participant_wishlists
         WHERE participant_id IN (SELECT id FROM participants WHERE event_id = ?)`,
      )
      .bind(eventId),
    db.prepare('DELETE FROM participants WHERE event_id = ?').bind(eventId),
    db.prepare('DELETE FROM event_budgets WHERE event_id = ?').bind(eventId),
    db.prepare('DELETE FROM events WHERE id = ?').bind(eventId),
  ])
}
