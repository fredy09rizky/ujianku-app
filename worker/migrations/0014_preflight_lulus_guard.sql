-- Corrective migration for preflight_lulus (owner decision D3 B, 26 Dec 2026).
--
-- 0006 rebuilt preflight_lulus but copied only the three legacy columns. Its
-- comment claimed the file was safe to re-run, yet a second run would drop
-- device_fp and consumed_at: every pass would become device-unbound and
-- reusable. 0006 is already applied and must never be edited, so this migration
-- repairs the schema and makes a future accidental re-run harmless:
--
-- 1. Rebuild preflight_lulus with the canonical five-column schema. This is a
--    safe reset, not a data backfill: a lost device_fp/consumed_at cannot be
--    reconstructed, and passes live at most 10 minutes (one-time preflight).
--    In-flight exam sessions are untouched; only a student sitting between
--    preflight and claim repeats the device check.
-- 2. Create a guard VIEW named preflight_lulus_v2 (the temporary name 0006
--    creates). If 0006 is ever executed again, its INSERT into that name fails
--    with "cannot modify preflight_lulus_v2 because it is a view" BEFORE its
--    DROP TABLE preflight_lulus runs, so the live bound/consumed passes stay
--    intact. The migration fails loudly instead of silently weakening passes.
--
-- The Worker keeps using the table name `preflight_lulus`. A future migration
-- that rebuilds this table must `DROP VIEW IF EXISTS preflight_lulus_v2` first,
-- then recreate the view after the rebuild.

DROP TABLE IF EXISTS preflight_lulus;
DROP TABLE IF EXISTS preflight_lulus_v2;

CREATE TABLE preflight_lulus (
  siswa_id INTEGER PRIMARY KEY REFERENCES siswa(id),
  lolos_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  device_fp TEXT,
  consumed_at TEXT
);

-- The weekly purge runs `DELETE FROM preflight_lulus WHERE expires_at < ?`.
CREATE INDEX IF NOT EXISTS idx_preflight_expires ON preflight_lulus(expires_at);

-- Guard against re-applying 0006; see the header comment. Kept intentionally.
CREATE VIEW preflight_lulus_v2 AS SELECT * FROM preflight_lulus;
