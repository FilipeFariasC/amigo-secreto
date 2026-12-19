-- Group hints become an organizer opt-in (ADR 0014).
-- New events default to hidden; events created before this change keep the
-- visibility their participants already had.

ALTER TABLE events ADD COLUMN show_group_hints INTEGER NOT NULL DEFAULT 0;

UPDATE events SET show_group_hints = 1;
