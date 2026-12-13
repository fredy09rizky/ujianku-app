-- One student = one active exam session (owner decision 9 Dec 2026).
--
-- The claim route already pre-checks this, but that check is not atomic: two
-- parallel claims for two DIFFERENT exams use two different tokens, so the
-- per-token compare-and-swap does not serialise them and both could insert an
-- active session. This partial unique index is the database backstop.
--
-- Only rows that are still "active" participate; finished sessions are ignored,
-- so history is unaffected. Created 13 Dec 2026 after verifying production and
-- local databases have no duplicate active sessions (otherwise the index build
-- would fail and should be fixed by closing the stale duplicate first).
CREATE UNIQUE INDEX IF NOT EXISTS idx_sesi_siswa_aktif
  ON sesi_ujian(siswa_id)
  WHERE status IN ('BERJALAN', 'TERPUTUS', 'TERKUNCI');
