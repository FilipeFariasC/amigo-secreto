-- Soft event cancellation.
--
-- Cancellation is stored as a timestamp overlay instead of a new value in
-- events.status: the status column has a CHECK constraint, and SQLite would
-- require rebuilding the events table (referenced by every event-owned table)
-- to extend it. The effective status is derived in the application:
-- cancelled_at IS NOT NULL means "cancelled", otherwise status applies.
--
-- Additive and reversible: older Worker versions ignore the column and keep
-- their existing behavior. Cancelled events follow the normal archive/purge
-- retention lifecycle.

ALTER TABLE events ADD COLUMN cancelled_at TEXT;
