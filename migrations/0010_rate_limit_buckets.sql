-- Fixed-window counters for per-IP and per-user rate limits.
--
-- bucket_key holds a rule name plus a SHA-256 digest of the network address or
-- the opaque user id; raw addresses are never stored.

CREATE TABLE rate_limit_buckets (
  bucket_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (bucket_key, window_start)
);

-- Supports pruning old windows from the retention job.
CREATE INDEX idx_rate_limit_buckets_window ON rate_limit_buckets (window_start);
