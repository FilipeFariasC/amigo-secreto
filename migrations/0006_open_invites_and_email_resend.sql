-- Reusable open invitation links and invitation email resend metadata.
--
-- Additive only: existing invitations default to personal links. Attempted
-- emails get their last-attempt timestamp backfilled from creation time so the
-- six-hour resend cooldown is enforced immediately after deployment.

ALTER TABLE invitations
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'personal' CHECK (kind IN ('personal', 'open'));

ALTER TABLE invitations ADD COLUMN email_last_attempt_at TEXT;

ALTER TABLE invitations ADD COLUMN email_attempts INTEGER NOT NULL DEFAULT 0;

UPDATE invitations
   SET email_last_attempt_at = created_at, email_attempts = 1
 WHERE email_status IN ('sent', 'failed');

-- One reusable open link per event; revoking it frees the slot.
CREATE UNIQUE INDEX idx_invitations_one_open
  ON invitations (event_id)
  WHERE kind = 'open' AND revoked_at IS NULL;
