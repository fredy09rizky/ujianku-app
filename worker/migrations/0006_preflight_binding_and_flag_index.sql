-- Preflight pass hardening: device binding + one-time use (owner policy, 5 Des 2026).
--
-- The pass is now bound to the device that ran the check and consumed by the
-- claim that uses it. A leaked or replayed pass therefore cannot start a second
-- session for another exam, student, or device. NULL `device_fp` keeps legacy
-- A2/A3 clients (they do not send a fingerprint) working: a null-bound pass
-- matches any device.
--
-- SQLite has no "ALTER TABLE ... ADD COLUMN IF NOT EXISTS", and this file must
-- stay safe to re-run (local dev DBs are rebuilt by hand), so the table is
-- rebuilt under a temporary name instead.
CREATE TABLE IF NOT EXISTS preflight_lulus_v2 (
  siswa_id INTEGER PRIMARY KEY REFERENCES siswa(id),
  lolos_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  device_fp TEXT,
  consumed_at TEXT
);

INSERT OR IGNORE INTO preflight_lulus_v2 (siswa_id, lolos_at, expires_at)
  SELECT siswa_id, lolos_at, expires_at FROM preflight_lulus;

DROP TABLE IF EXISTS preflight_lulus;

ALTER TABLE preflight_lulus_v2 RENAME TO preflight_lulus;

-- The weekly purge runs `DELETE FROM preflight_lulus WHERE expires_at < ?`.
CREATE INDEX IF NOT EXISTS idx_preflight_expires ON preflight_lulus(expires_at);

-- Berita acara / monitor flags query event_log per exam, type and session
-- (`WHERE ujian_id = ? AND sesi_id IS NOT NULL AND type IN (...)`). Without this
-- composite index a growing event_log is scanned per monitor poll.
CREATE INDEX IF NOT EXISTS idx_event_ujian_type_sesi ON event_log(ujian_id, type, sesi_id);
