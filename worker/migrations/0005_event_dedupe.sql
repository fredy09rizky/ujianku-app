-- Idempotent client events (SISA #91 / audit 5 Des 2026).
--
-- The offline queue already assigns each event a UUID, but the id was dropped
-- before sending, so a retried flush could insert EXIT_FORCED twice and add two
-- strikes. Client ids are stored per session and a partial unique index makes
-- the insert idempotent; server-authored events keep client_event_id NULL and
-- are unaffected (SQLite treats NULLs as distinct in a unique index).
ALTER TABLE event_log ADD COLUMN client_event_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_event_client
  ON event_log(sesi_id, client_event_id)
  WHERE client_event_id IS NOT NULL;
