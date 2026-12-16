-- Optional gift spending range per event and one wishlist per participant.
--
-- Additive only: a missing row means the event has no spending range or the
-- participant has not shared a hint. Budgets are stored as integer minor units
-- (centavos) to avoid floating-point money errors.

CREATE TABLE event_budgets (
  event_id TEXT PRIMARY KEY REFERENCES events (id),
  currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
  min_minor INTEGER NOT NULL DEFAULT 0 CHECK (min_minor >= 0),
  max_minor INTEGER NOT NULL CHECK (max_minor >= min_minor),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE participant_wishlists (
  participant_id TEXT PRIMARY KEY REFERENCES participants (id),
  content TEXT NOT NULL CHECK (length(trim(content)) > 0 AND length(content) <= 2000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
