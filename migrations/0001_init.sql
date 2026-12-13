-- Amigo Secreto schema.
-- Timestamps are ISO-8601 UTC strings. Display conversion happens in the browser.
-- Personal data is intentionally minimal: Google subject, display name, email, photo URL.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  picture_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX idx_sessions_user ON sessions (user_id);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);

CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  return_to TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX idx_oauth_states_expires ON oauth_states (expires_at);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL REFERENCES users (id),
  title TEXT NOT NULL,
  description TEXT,
  location TEXT NOT NULL,
  timezone TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  invitation_deadline TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'collecting' CHECK (status IN ('collecting', 'drawing', 'drawn', 'archived')),
  reveal_to_organizer INTEGER NOT NULL DEFAULT 0,
  draw_started_at TEXT,
  drawn_at TEXT,
  archived_at TEXT,
  archive_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_events_organizer ON events (organizer_id, starts_at);
CREATE INDEX idx_events_retention ON events (archived_at, starts_at);

CREATE TABLE participants (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events (id),
  user_id TEXT NOT NULL REFERENCES users (id),
  role TEXT NOT NULL DEFAULT 'participant' CHECK (role IN ('organizer', 'participant')),
  status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'removed')),
  joined_at TEXT NOT NULL,
  removed_at TEXT,
  UNIQUE (event_id, user_id)
);

CREATE INDEX idx_participants_event ON participants (event_id, status);
CREATE INDEX idx_participants_user ON participants (user_id, status);

CREATE TABLE invitations (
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
  email_status TEXT NOT NULL DEFAULT 'not_requested' CHECK (email_status IN ('not_requested', 'sent', 'failed')),
  email_idempotency_key TEXT
);

CREATE INDEX idx_invitations_event ON invitations (event_id, created_at);

CREATE TABLE draws (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE REFERENCES events (id),
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  participant_count INTEGER NOT NULL,
  algorithm TEXT NOT NULL
);

CREATE TABLE assignments (
  id TEXT PRIMARY KEY,
  draw_id TEXT NOT NULL REFERENCES draws (id),
  event_id TEXT NOT NULL REFERENCES events (id),
  giver_participant_id TEXT NOT NULL REFERENCES participants (id),
  receiver_participant_id TEXT NOT NULL REFERENCES participants (id),
  UNIQUE (event_id, giver_participant_id),
  UNIQUE (event_id, receiver_participant_id),
  CHECK (giver_participant_id <> receiver_participant_id)
);

CREATE INDEX idx_assignments_event ON assignments (event_id);
