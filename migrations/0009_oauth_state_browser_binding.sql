-- Bind OAuth state to the browser that started the flow (login CSRF defense).
--
-- Nullable so the migration is additive: rows created by the previous Worker
-- version have no binding and are rejected by the new consume path, so an
-- in-flight login simply restarts instead of completing without the binding.

ALTER TABLE oauth_states ADD COLUMN browser_hash TEXT;
