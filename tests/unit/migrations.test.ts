/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const migrationSql = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../migrations/${name}`, import.meta.url).href), 'utf8')

const oldSchema = (): DatabaseSync => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(migrationSql('0001_init.sql'))
  return db
}

const insertLegacyUser = (
  db: DatabaseSync,
  row: { id: string; googleSub: string; email: string; name: string },
): void => {
  db.prepare(
    `INSERT INTO users (id, google_sub, email, email_verified, name, picture_url, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, NULL, '2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z')`,
  ).run(row.id, row.googleSub, row.email, row.name)
}

describe('migration 0002_auth_identities', () => {
  it('backfills Google and development identities and oauth state providers', () => {
    const db = oldSchema()
    insertLegacyUser(db, {
      id: 'user-google',
      googleSub: '109876543210987654321',
      email: 'google@example.com',
      name: 'Google User',
    })
    insertLegacyUser(db, {
      id: 'user-dev',
      googleSub: 'dev:olga@example.com',
      email: 'olga@example.com',
      name: 'Olga Dev',
    })
    db.prepare(
      `INSERT INTO oauth_states (state_hash, nonce, code_verifier, return_to, created_at, expires_at)
       VALUES ('hash-1', 'nonce', 'verifier', '/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:10:00.000Z')`,
    ).run()

    db.exec(migrationSql('0002_auth_identities.sql'))

    const identities = db
      .prepare(
        `SELECT provider, provider_subject, user_id, created_at, updated_at
         FROM auth_identities
         ORDER BY provider`,
      )
      .all()

    expect(identities).toEqual([
      {
        provider: 'dev',
        provider_subject: 'olga@example.com',
        user_id: 'user-dev',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-02T00:00:00.000Z',
      },
      {
        provider: 'google',
        provider_subject: '109876543210987654321',
        user_id: 'user-google',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-02T00:00:00.000Z',
      },
    ])

    const state = db
      .prepare('SELECT provider FROM oauth_states WHERE state_hash = ?')
      .get('hash-1') as { provider: string }
    expect(state.provider).toBe('google')

    db.close()
  })

  it('enforces unique provider subjects and allows multiple identities per user', () => {
    const db = oldSchema()
    insertLegacyUser(db, {
      id: 'user-1',
      googleSub: 'google-subject',
      email: 'person@example.com',
      name: 'Person',
    })
    db.exec(migrationSql('0002_auth_identities.sql'))

    const insertIdentity = db.prepare(
      `INSERT INTO auth_identities (provider, provider_subject, user_id, created_at, updated_at)
       VALUES (?, ?, ?, '2026-02-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')`,
    )

    expect(() => insertIdentity.run('google', 'google-subject', 'user-1')).toThrow()
    expect(() => insertIdentity.run('dev', 'person@example.com', 'user-1')).not.toThrow()
    expect(() => insertIdentity.run('google', 'other-subject', 'user-1')).not.toThrow()
    expect(() => insertIdentity.run('google', 'missing-user', 'user-2')).toThrow()
    expect(() => insertIdentity.run('', 'subject', 'user-1')).toThrow()

    db.close()
  })

  it('defaults legacy oauth state inserts to google after the migration', () => {
    const db = oldSchema()
    db.exec(migrationSql('0002_auth_identities.sql'))

    db.prepare(
      `INSERT INTO oauth_states (state_hash, nonce, code_verifier, return_to, created_at, expires_at)
       VALUES ('hash-2', 'nonce', 'verifier', '/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:10:00.000Z')`,
    ).run()

    const state = db
      .prepare('SELECT provider FROM oauth_states WHERE state_hash = ?')
      .get('hash-2') as { provider: string }
    expect(state.provider).toBe('google')

    db.close()
  })
})

const schemaWithEvent = (): DatabaseSync => {
  const db = oldSchema()
  db.exec(migrationSql('0002_auth_identities.sql'))
  db.exec(migrationSql('0003_gift_rules_and_wishlists.sql'))
  insertLegacyUser(db, {
    id: 'user-1',
    googleSub: 'google-1',
    email: 'person@example.com',
    name: 'Person',
  })
  db.prepare(
    `INSERT INTO events
       (id, organizer_id, title, location, timezone, starts_at, invitation_deadline,
        created_at, updated_at)
     VALUES ('event-1', 'user-1', 'Event', 'Room', 'UTC', '2030-12-24T20:00:00.000Z',
             '2030-12-20T20:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  ).run()
  db.prepare(
    `INSERT INTO participants (id, event_id, user_id, role, status, joined_at)
     VALUES ('participant-1', 'event-1', 'user-1', 'organizer', 'accepted',
             '2026-01-01T00:00:00.000Z')`,
  ).run()
  return db
}

describe('migration 0003_gift_rules_and_wishlists', () => {
  it('enforces budget currency, non-negative amounts, and range ordering', () => {
    const db = schemaWithEvent()
    const insertBudget = db.prepare(
      `INSERT INTO event_budgets (event_id, currency, min_minor, max_minor, created_at, updated_at)
       VALUES (?, ?, ?, ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    )

    expect(() => insertBudget.run('event-1', 'BRL', 0, 10000)).not.toThrow()
    expect(() => insertBudget.run('event-1', 'BRL', 0, 10000)).toThrow()
    expect(() => insertBudget.run('event-missing', 'BRL', 0, 10000)).toThrow()

    const updateBudget = db.prepare(
      'UPDATE event_budgets SET min_minor = ?, max_minor = ?, currency = ? WHERE event_id = ?',
    )
    expect(() => updateBudget.run(5000, 1000, 'BRL', 'event-1')).toThrow()
    expect(() => updateBudget.run(-1, 1000, 'BRL', 'event-1')).toThrow()
    expect(() => updateBudget.run(0, 1000, 'USD', 'event-1')).toThrow()

    db.close()
  })

  it('stores one non-empty wishlist per participant within the length limit', () => {
    const db = schemaWithEvent()
    const insertWishlist = db.prepare(
      `INSERT INTO participant_wishlists (participant_id, content, created_at, updated_at)
       VALUES (?, ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    )

    expect(() => insertWishlist.run('participant-1', 'Livro de receitas')).not.toThrow()
    expect(() => insertWishlist.run('participant-1', 'Outra pista')).toThrow()
    expect(() => insertWishlist.run('participant-missing', 'Pista')).toThrow()

    db.prepare('DELETE FROM participant_wishlists WHERE participant_id = ?').run('participant-1')
    expect(() => insertWishlist.run('participant-1', '   ')).toThrow()
    expect(() => insertWishlist.run('participant-1', 'x'.repeat(2001))).toThrow()
    expect(() => insertWishlist.run('participant-1', 'x'.repeat(2000))).not.toThrow()

    db.close()
  })
})

const schemaWithAssignment = (): DatabaseSync => {
  const db = schemaWithEvent()
  db.exec(migrationSql('0004_assignment_email_deliveries.sql'))
  insertLegacyUser(db, {
    id: 'user-2',
    googleSub: 'google-2',
    email: 'guest@example.com',
    name: 'Guest',
  })
  db.prepare(
    `INSERT INTO participants (id, event_id, user_id, role, status, joined_at)
     VALUES ('participant-2', 'event-1', 'user-2', 'participant', 'accepted',
             '2026-01-01T00:00:00.000Z')`,
  ).run()
  db.prepare(
    `INSERT INTO draws (id, event_id, created_by, created_at, participant_count, algorithm)
     VALUES ('draw-1', 'event-1', 'user-1', '2026-01-01T00:00:00.000Z', 2, 'sattolo-single-cycle')`,
  ).run()
  db.prepare(
    `INSERT INTO assignments
       (id, draw_id, event_id, giver_participant_id, receiver_participant_id)
     VALUES ('assignment-1', 'draw-1', 'event-1', 'participant-1', 'participant-2')`,
  ).run()
  return db
}

describe('migration 0005_invitation_email_disabled', () => {
  it('preserves invitations and allows the disabled email status', () => {
    const db = schemaWithEvent()
    db.prepare(
      `INSERT INTO invitations
         (id, event_id, token_hash, email, created_by, created_at, expires_at,
          email_status, email_idempotency_key)
       VALUES ('invitation-1', 'event-1', 'token-hash-1', 'friend@example.com', 'user-1',
               '2026-01-01T00:00:00.000Z', '2030-12-20T20:00:00.000Z', 'failed',
               'invitation:invitation-1')`,
    ).run()

    db.exec(migrationSql('0005_invitation_email_disabled.sql'))

    const preserved = db
      .prepare(
        `SELECT email, email_status, email_idempotency_key
         FROM invitations WHERE id = 'invitation-1'`,
      )
      .get()
    expect(preserved).toEqual({
      email: 'friend@example.com',
      email_status: 'failed',
      email_idempotency_key: 'invitation:invitation-1',
    })

    const insertInvitation = db.prepare(
      `INSERT INTO invitations
         (id, event_id, token_hash, created_by, created_at, expires_at, email_status)
       VALUES (?, 'event-1', ?, 'user-1', '2026-01-01T00:00:00.000Z',
               '2030-12-20T20:00:00.000Z', ?)`,
    )
    expect(() => insertInvitation.run('invitation-2', 'token-hash-2', 'disabled')).not.toThrow()
    expect(() => insertInvitation.run('invitation-3', 'token-hash-3', 'bogus')).toThrow()

    const index = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_invitations_event'",
      )
      .get()
    expect(index).toEqual({ name: 'idx_invitations_event' })
    db.close()
  })
})

describe('migration 0007_group_hints_setting', () => {
  it('adds the opt-in flag, keeps existing events visible, and hides new ones', () => {
    const db = schemaWithEvent()
    db.exec(migrationSql('0007_group_hints_setting.sql'))

    expect(db.prepare("SELECT show_group_hints FROM events WHERE id = 'event-1'").get()).toEqual({
      show_group_hints: 1,
    })

    db.prepare(
      `INSERT INTO events
         (id, organizer_id, title, location, timezone, starts_at, invitation_deadline,
          created_at, updated_at)
       VALUES ('event-2', 'user-1', 'New event', 'Room', 'UTC', '2030-12-24T20:00:00.000Z',
               '2030-12-20T20:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    ).run()
    expect(db.prepare("SELECT show_group_hints FROM events WHERE id = 'event-2'").get()).toEqual({
      show_group_hints: 0,
    })
    db.close()
  })
})

describe('migration 0006_open_invites_and_email_resend', () => {
  it('adds invite kinds and resend metadata while preserving existing rows', () => {
    const db = schemaWithEvent()
    db.prepare(
      `INSERT INTO invitations
         (id, event_id, token_hash, email, created_by, created_at, expires_at,
          email_status, email_idempotency_key)
       VALUES ('invitation-1', 'event-1', 'token-hash-1', 'friend@example.com', 'user-1',
               '2026-01-01T00:00:00.000Z', '2030-12-20T20:00:00.000Z', 'sent',
               'invitation:invitation-1')`,
    ).run()

    db.exec(migrationSql('0005_invitation_email_disabled.sql'))
    db.exec(migrationSql('0006_open_invites_and_email_resend.sql'))

    const legacy = db
      .prepare(
        `SELECT kind, email_status, email_last_attempt_at, email_attempts
         FROM invitations WHERE id = 'invitation-1'`,
      )
      .get()
    expect(legacy).toEqual({
      kind: 'personal',
      email_status: 'sent',
      email_last_attempt_at: '2026-01-01T00:00:00.000Z',
      email_attempts: 1,
    })

    const insertOpen = db.prepare(
      `INSERT INTO invitations (id, event_id, token_hash, kind, created_by, created_at, expires_at)
       VALUES (?, 'event-1', ?, 'open', 'user-1', '2026-01-01T00:00:00.000Z',
               '2030-12-20T20:00:00.000Z')`,
    )
    expect(() => insertOpen.run('invitation-2', 'token-hash-2')).not.toThrow()
    expect(() => insertOpen.run('invitation-3', 'token-hash-3')).toThrow()
    expect(() =>
      db
        .prepare(
          `INSERT INTO invitations
             (id, event_id, token_hash, kind, created_by, created_at, expires_at)
           VALUES ('invitation-4', 'event-1', 'token-hash-4', 'other', 'user-1',
                   '2026-01-01T00:00:00.000Z', '2030-12-20T20:00:00.000Z')`,
        )
        .run(),
    ).toThrow()

    db.prepare(
      "UPDATE invitations SET revoked_at = '2026-01-02T00:00:00.000Z' WHERE id = 'invitation-2'",
    ).run()
    expect(() => insertOpen.run('invitation-5', 'token-hash-5')).not.toThrow()
    db.close()
  })
})

describe('migration 0011_event_cancellation', () => {
  it('adds a nullable cancellation timestamp and keeps the status constraint', () => {
    const db = schemaWithEvent()
    db.exec(migrationSql('0011_event_cancellation.sql'))

    expect(db.prepare("SELECT cancelled_at FROM events WHERE id = 'event-1'").get()).toEqual({
      cancelled_at: null,
    })

    db.prepare(
      "UPDATE events SET cancelled_at = '2026-02-01T00:00:00.000Z' WHERE id = 'event-1'",
    ).run()
    expect(db.prepare("SELECT cancelled_at FROM events WHERE id = 'event-1'").get()).toEqual({
      cancelled_at: '2026-02-01T00:00:00.000Z',
    })

    // Cancellation is an overlay: the lifecycle status CHECK stays unchanged,
    // which is why no events table rebuild is needed.
    expect(() =>
      db.prepare("UPDATE events SET status = 'cancelled' WHERE id = 'event-1'").run(),
    ).toThrow()
    db.close()
  })
})

describe('migration 0013_event_confirmation', () => {
  it('adds confirmed_at, backfills drawn events, and keeps the status constraint', () => {
    const db = schemaWithEvent()
    db.exec(migrationSql('0011_event_cancellation.sql'))

    db.prepare(
      `INSERT INTO events
         (id, organizer_id, title, location, timezone, starts_at, invitation_deadline,
          status, drawn_at, created_at, updated_at)
       VALUES ('event-drawn', 'user-1', 'Drawn', 'Room', 'UTC',
               '2030-12-24T20:00:00.000Z', '2030-12-20T20:00:00.000Z', 'drawn',
               '2026-02-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z',
               '2026-02-02T00:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events
         (id, organizer_id, title, location, timezone, starts_at, invitation_deadline,
          status, created_at, updated_at)
       VALUES ('event-drawn-no-drawn-at', 'user-1', 'Drawn', 'Room', 'UTC',
               '2030-12-24T20:00:00.000Z', '2030-12-20T20:00:00.000Z', 'drawn',
               '2026-01-01T00:00:00.000Z', '2026-02-03T00:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events
         (id, organizer_id, title, location, timezone, starts_at, invitation_deadline,
          status, drawn_at, created_at, updated_at)
       VALUES ('event-archived', 'user-1', 'Archived', 'Room', 'UTC',
               '2030-12-24T20:00:00.000Z', '2030-12-20T20:00:00.000Z', 'archived',
               '2026-02-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z',
               '2026-02-02T00:00:00.000Z')`,
    ).run()

    db.exec(migrationSql('0013_event_confirmation.sql'))

    const confirmedAt = (id: string) =>
      (
        db.prepare('SELECT confirmed_at FROM events WHERE id = ?').get(id) as {
          confirmed_at: string | null
        }
      ).confirmed_at

    expect(confirmedAt('event-1')).toBeNull()
    expect(confirmedAt('event-drawn')).toBe('2026-02-01T00:00:00.000Z')
    expect(confirmedAt('event-drawn-no-drawn-at')).toBe('2026-02-03T00:00:00.000Z')
    expect(confirmedAt('event-archived')).toBeNull()

    // The status CHECK stays unchanged: confirmation is an overlay column.
    expect(() =>
      db.prepare("UPDATE events SET status = 'confirmed' WHERE id = 'event-1'").run(),
    ).toThrow()

    db.prepare(
      "UPDATE events SET cancelled_at = '2026-03-01T00:00:00.000Z' WHERE id = 'event-drawn'",
    ).run()
    expect(
      db.prepare('SELECT confirmed_at, cancelled_at FROM events WHERE id = ?').get('event-drawn'),
    ).toEqual({
      confirmed_at: '2026-02-01T00:00:00.000Z',
      cancelled_at: '2026-03-01T00:00:00.000Z',
    })
    db.close()
  })
})

describe('migration 0009_oauth_state_browser_binding', () => {
  it('adds a nullable browser hash without breaking existing state rows', () => {
    const db = oldSchema()
    db.prepare(
      `INSERT INTO oauth_states
         (state_hash, nonce, code_verifier, return_to, created_at, expires_at)
       VALUES ('hash-legacy', 'nonce', 'verifier', '/', '2026-01-01T00:00:00.000Z',
               '2026-01-01T00:10:00.000Z')`,
    ).run()

    db.exec(migrationSql('0009_oauth_state_browser_binding.sql'))

    expect(
      db.prepare("SELECT browser_hash FROM oauth_states WHERE state_hash = 'hash-legacy'").get(),
    ).toEqual({ browser_hash: null })

    db.prepare(
      `INSERT INTO oauth_states
         (state_hash, nonce, code_verifier, return_to, created_at, expires_at, browser_hash)
       VALUES ('hash-bound', 'nonce', 'verifier', '/', '2026-01-01T00:00:00.000Z',
               '2026-01-01T00:10:00.000Z', 'browser-digest')`,
    ).run()

    expect(
      db.prepare("SELECT browser_hash FROM oauth_states WHERE state_hash = 'hash-bound'").get(),
    ).toEqual({ browser_hash: 'browser-digest' })
    db.close()
  })
})

describe('migration 0010_rate_limit_buckets', () => {
  it('keeps one counter per bucket and window and rejects negative counts', () => {
    const db = oldSchema()
    db.exec(migrationSql('0010_rate_limit_buckets.sql'))

    const upsert = db.prepare(
      `INSERT INTO rate_limit_buckets (bucket_key, window_start, count)
       VALUES (?, ?, 1)
       ON CONFLICT (bucket_key, window_start) DO UPDATE SET count = count + 1`,
    )
    upsert.run('auth_start:ip:abcd', 1000)
    upsert.run('auth_start:ip:abcd', 1000)
    upsert.run('auth_start:ip:abcd', 2000)

    expect(
      db.prepare('SELECT window_start, count FROM rate_limit_buckets ORDER BY window_start').all(),
    ).toEqual([
      { window_start: 1000, count: 2 },
      { window_start: 2000, count: 1 },
    ])

    expect(() =>
      db
        .prepare(
          'INSERT INTO rate_limit_buckets (bucket_key, window_start, count) VALUES (?, ?, ?)',
        )
        .run('other', 1000, -1),
    ).toThrow()
    db.close()
  })
})

describe('migration 0004_assignment_email_deliveries', () => {
  it('enforces delivery status, unique keys, and assignment/event references', () => {
    const db = schemaWithAssignment()
    const insertDelivery = db.prepare(
      `INSERT INTO assignment_email_deliveries
         (assignment_id, event_id, status, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    )

    expect(() =>
      insertDelivery.run('assignment-1', 'event-1', 'pending', 'assignment-email:assignment-1:1'),
    ).not.toThrow()
    expect(() =>
      insertDelivery.run('assignment-1', 'event-1', 'pending', 'assignment-email:assignment-1:2'),
    ).toThrow()
    expect(() =>
      insertDelivery.run('assignment-1', 'event-1', 'pending', 'assignment-email:assignment-1:3'),
    ).toThrow()

    db.prepare('DELETE FROM assignment_email_deliveries WHERE assignment_id = ?').run(
      'assignment-1',
    )
    expect(() =>
      insertDelivery.run('assignment-missing', 'event-1', 'pending', 'assignment-email:missing:1'),
    ).toThrow()
    expect(() =>
      insertDelivery.run('assignment-1', 'event-1', 'sending', 'assignment-email:assignment-1:1'),
    ).toThrow()
    expect(() => insertDelivery.run('assignment-1', 'event-1', 'pending', 'short')).toThrow()

    db.close()
  })
})

describe('migration 0012_removal_redraw_notifications', () => {
  const schemaWithDraw = (): DatabaseSync => {
    const db = schemaWithAssignment()
    db.exec(migrationSql('0012_removal_redraw_notifications.sql'))
    return db
  }

  it('backfills draw revision metadata and keeps the current draw authoritative', () => {
    const db = schemaWithDraw()

    expect(
      db.prepare("SELECT revision, strategy, updated_at FROM draws WHERE id = 'draw-1'").get(),
    ).toEqual({
      revision: 1,
      strategy: 'initial',
      updated_at: '2026-01-01T00:00:00.000Z',
    })

    db.prepare(
      "UPDATE draws SET revision = 2, strategy = 'repair', updated_at = '2026-02-01T00:00:00.000Z' WHERE id = 'draw-1'",
    ).run()
    expect(db.prepare("SELECT revision, strategy FROM draws WHERE id = 'draw-1'").get()).toEqual({
      revision: 2,
      strategy: 'repair',
    })
    expect(() =>
      db.prepare("UPDATE draws SET strategy = 'bogus' WHERE id = 'draw-1'").run(),
    ).toThrow()
    db.close()
  })

  it('records superseded draw revisions as metadata tied to the current draw', () => {
    const db = schemaWithDraw()
    const insertRevision = db.prepare(
      `INSERT INTO draw_revisions
         (id, event_id, draw_id, revision, strategy, participant_count, created_by,
          created_at, superseded_at, superseded_by)
       VALUES (?, 'event-1', 'draw-1', ?, 'initial', 2, 'user-1',
               '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z', 'user-1')`,
    )

    expect(() => insertRevision.run('revision-1', 1)).not.toThrow()
    expect(() => insertRevision.run('revision-2', 1)).toThrow()
    expect(() => insertRevision.run('revision-3', 2)).not.toThrow()
    expect(() => insertRevision.run('revision-4', 0)).toThrow()
    db.close()
  })

  it('distinguishes removal reasons and leaves existing memberships accepted', () => {
    const db = schemaWithDraw()

    expect(
      db.prepare("SELECT removal_reason FROM participants WHERE id = 'participant-1'").get(),
    ).toEqual({
      removal_reason: null,
    })
    db.prepare(
      "UPDATE participants SET status = 'removed', removed_at = '2026-02-01T00:00:00.000Z', removal_reason = 'left' WHERE id = 'participant-1'",
    ).run()
    expect(
      db
        .prepare("SELECT status, removal_reason FROM participants WHERE id = 'participant-1'")
        .get(),
    ).toEqual({
      status: 'removed',
      removal_reason: 'left',
    })
    expect(() =>
      db
        .prepare("UPDATE participants SET removal_reason = 'bogus' WHERE id = 'participant-1'")
        .run(),
    ).toThrow()
    db.close()
  })

  it('stores one notification outbox row per idempotency key and valid status', () => {
    const db = schemaWithDraw()
    const insertNotification = db.prepare(
      `INSERT INTO notification_email_deliveries
         (id, event_id, kind, recipient_user_id, subject_participant_id, status,
          idempotency_key, created_at, updated_at)
       VALUES (?, 'event-1', ?, 'user-1', 'participant-1', ?, ?,
               '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    )

    expect(() =>
      insertNotification.run(
        'notification-1',
        'participant_removed',
        'pending',
        'notification:participant-removed:participant-1:2026-02-01T00:00:00.000Z',
      ),
    ).not.toThrow()
    expect(() =>
      insertNotification.run(
        'notification-2',
        'participant_left',
        'pending',
        'notification:participant-removed:participant-1:2026-02-01T00:00:00.000Z',
      ),
    ).toThrow()
    expect(() =>
      insertNotification.run('notification-3', 'bogus', 'pending', 'notification:bogus:1'),
    ).toThrow()
    expect(() =>
      insertNotification.run(
        'notification-4',
        'event_cancelled',
        'sending',
        'notification:cancel:1',
      ),
    ).toThrow()
    db.close()
  })
})
