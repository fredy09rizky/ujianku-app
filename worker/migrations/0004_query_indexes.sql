-- Indexes for hot queries and for the weekly retention purge (audit BE-04/BE-25).
--
-- `token` was only indexed by (ujian_id) and (ujian_id, siswa_id). Both queries
-- used by `/app/login` and `/app/profile` filter by `siswa_id` alone, so they
-- full-scanned a table that keeps growing (tokens are never purged). D1 bills
-- rows read, so this also protects the free daily quota.
CREATE INDEX IF NOT EXISTS idx_token_siswa ON token(siswa_id);

-- Purge runs `DELETE FROM event_log WHERE ts < ?` and `attempt_log WHERE ts < ?`.
-- Without a ts-leading index both statements scan the whole table, and a large
-- DELETE can exceed the free plan's execution limits.
CREATE INDEX IF NOT EXISTS idx_event_ts ON event_log(ts);
CREATE INDEX IF NOT EXISTS idx_attempt_ts ON attempt_log(ts);

-- Admin deletion guard checks token_cadangan.issued_by.
CREATE INDEX IF NOT EXISTS idx_token_cadangan_issued_by ON token_cadangan(issued_by);
