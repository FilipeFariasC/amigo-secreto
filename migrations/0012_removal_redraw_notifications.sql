-- Post-draw participant removal, draw revisions, and notification outbox.
--
-- Additive and reversible: older Workers ignore the new columns and tables.
-- The single `draws` row per event stays the *current* draw. When the organizer
-- repairs or redraws after a removal, the previous revision is recorded here as
-- metadata only (who/when/strategy/count); old assignment pairs are discarded
-- on purpose, because they are personal data that is no longer needed and the
-- existing `assignments` uniqueness constraints describe only the current draw.
--
-- `removal_reason` distinguishes a voluntary exit from an organizer removal for
-- audit; membership itself is still `participants.status = 'removed'`.
--
-- `notification_email_deliveries` is a durable outbox like
-- `assignment_email_deliveries`: it stores only opaque ids, status, counters,
-- and idempotency keys. Addresses and names are joined at delivery time.

ALTER TABLE participants ADD COLUMN removal_reason TEXT
  CHECK (removal_reason IN ('left', 'removed_by_organizer') OR removal_reason IS NULL);

ALTER TABLE draws ADD COLUMN revision INTEGER NOT NULL DEFAULT 1
  CHECK (revision >= 1);
ALTER TABLE draws ADD COLUMN strategy TEXT NOT NULL DEFAULT 'initial'
  CHECK (strategy IN ('initial', 'redraw', 'repair'));
ALTER TABLE draws ADD COLUMN updated_at TEXT;
UPDATE draws SET updated_at = created_at WHERE updated_at IS NULL;
-- Internal marker for the exact redraw/repair transition that owns a batch.
-- Guards cannot rely on revision alone: a stale request could otherwise match
-- a revision advanced by another request.
ALTER TABLE draws ADD COLUMN last_transition_id TEXT;

CREATE TABLE draw_revisions (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id),
  draw_id TEXT NOT NULL REFERENCES draws (id),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  strategy TEXT NOT NULL CHECK (strategy IN ('initial', 'redraw', 'repair')),
  participant_count INTEGER NOT NULL CHECK (participant_count >= 0),
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  superseded_at TEXT NOT NULL,
  superseded_by TEXT NOT NULL REFERENCES users (id),
  UNIQUE (event_id, revision)
);

CREATE INDEX idx_draw_revisions_event ON draw_revisions (event_id, revision);

CREATE TABLE notification_email_deliveries (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id),
  kind TEXT NOT NULL CHECK (kind IN ('participant_left', 'participant_removed', 'event_cancelled')),
  recipient_user_id TEXT NOT NULL REFERENCES users (id),
  subject_participant_id TEXT REFERENCES participants (id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'unknown')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  attempt_number INTEGER NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error_code TEXT,
  last_attempt_at TEXT,
  next_attempt_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_notification_email_deliveries_event
  ON notification_email_deliveries (event_id, status);
CREATE INDEX idx_notification_email_deliveries_due
  ON notification_email_deliveries (status, next_attempt_at);
