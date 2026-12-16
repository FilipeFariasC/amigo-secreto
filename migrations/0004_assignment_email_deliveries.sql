-- Per-assignment email delivery outbox.
--
-- Rows are created atomically with the draw so every assignment has a durable
-- delivery record. Email addresses and receiver names are never stored here;
-- they are joined at delivery time and only status/counters/opaque keys are
-- persisted. `idempotency_key` is the FMail RPC key for the current attempt.

CREATE TABLE assignment_email_deliveries (
  assignment_id TEXT PRIMARY KEY REFERENCES assignments (id),
  event_id TEXT NOT NULL REFERENCES events (id),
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

CREATE INDEX idx_assignment_email_deliveries_event ON assignment_email_deliveries (event_id, status);
CREATE INDEX idx_assignment_email_deliveries_due ON assignment_email_deliveries (status, next_attempt_at);
