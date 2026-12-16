-- Add 'disabled' to invitation email delivery statuses for invitations created
-- when email transport is not configured (missing EMAIL binding or EMAIL_FROM).
--
-- SQLite cannot alter a CHECK constraint in place, so rebuild the table and
-- copy every existing invitation unchanged. No table references invitations,
-- so the rebuild preserves referential integrity from invitations to events
-- and users.

CREATE TABLE invitations_new (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id),
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  consumed_by TEXT REFERENCES users (id),
  revoked_at TEXT,
  revoke_reason TEXT,
  email_status TEXT NOT NULL DEFAULT 'not_requested' CHECK (email_status IN ('not_requested', 'sent', 'failed', 'disabled')),
  email_idempotency_key TEXT
);

INSERT INTO invitations_new (
  id, event_id, token_hash, email, created_by, created_at, expires_at,
  consumed_at, consumed_by, revoked_at, revoke_reason, email_status,
  email_idempotency_key
)
SELECT
  id, event_id, token_hash, email, created_by, created_at, expires_at,
  consumed_at, consumed_by, revoked_at, revoke_reason, email_status,
  email_idempotency_key
FROM invitations;

DROP TABLE invitations;

ALTER TABLE invitations_new RENAME TO invitations;

CREATE INDEX idx_invitations_event ON invitations (event_id, created_at);
