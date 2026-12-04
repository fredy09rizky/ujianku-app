-- Preflight pass gate (N1): `/app/exam/claim` must not start a session unless
-- the same student recently ran a clean `/app/preflight` check.
--
-- Keyed by `siswa_id` only, deliberately WITHOUT device_fp: the old A2/A3
-- clients do not send `device_fp` to `/app/preflight`, so a device-bound key
-- would break them. The pass is short-lived (60 minutes, enforced by the
-- worker) and is cleared as soon as a later preflight reports a blocker.
--
-- Idempotent by design so it is safe to re-apply to an existing local database.

CREATE TABLE IF NOT EXISTS preflight_lulus (
  siswa_id INTEGER PRIMARY KEY REFERENCES siswa(id),
  lolos_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
