-- Draw confirmation as an additive overlay, mirroring cancellation (migration 0011).
--
-- The CHECK-constrained `events.status` column stays `drawn`; `confirmed_at`
-- marks that the organizer confirmed the provisional draw. Effective status
-- precedence is cancelled > archived > confirmed > raw status.
--
-- Existing drawn events are backfilled as confirmed so their current
-- assignments and pending assignment email deliveries keep working exactly as
-- before. Collecting and archived rows stay untouched.

ALTER TABLE events ADD COLUMN confirmed_at TEXT;

UPDATE events
   SET confirmed_at = COALESCE(drawn_at, updated_at, created_at)
 WHERE status = 'drawn' AND confirmed_at IS NULL;
