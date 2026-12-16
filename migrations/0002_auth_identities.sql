-- Provider-neutral sign-in identities.
--
-- An identity is unique per provider and provider-issued subject. A user may
-- have more than one identity in the future; account linking stays explicit.
--
-- `users.google_sub` remains temporarily as a dual-write compatibility column
-- so the rollout stays expand/contract safe for older Worker versions. After
-- this migration it is no longer the source of truth for login lookup.
--
-- Existing rows:
--   - Google identities store the Google `sub` directly.
--   - Development logins used `dev:<lowercased email>` in `google_sub`; the
--     provider-neutral subject is the email without the `dev:` prefix.

CREATE TABLE auth_identities (
  provider TEXT NOT NULL CHECK (length(provider) > 0),
  provider_subject TEXT NOT NULL CHECK (length(provider_subject) > 0),
  user_id TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_subject)
);

CREATE INDEX idx_auth_identities_user ON auth_identities (user_id);

INSERT INTO auth_identities (provider, provider_subject, user_id, created_at, updated_at)
SELECT
  CASE WHEN substr(google_sub, 1, 4) = 'dev:' THEN 'dev' ELSE 'google' END,
  CASE WHEN substr(google_sub, 1, 4) = 'dev:' THEN substr(google_sub, 5) ELSE google_sub END,
  id,
  created_at,
  updated_at
FROM users;

-- Bind each OAuth authorization state to the provider that created it.
-- Existing rows and older Worker inserts default to Google; a callback must
-- present the matching provider when consuming the state.
ALTER TABLE oauth_states ADD COLUMN provider TEXT NOT NULL DEFAULT 'google';
