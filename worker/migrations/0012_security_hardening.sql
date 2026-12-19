-- Audit 19 Dec 2026: one row per failed login (instead of three attempt_log
-- rows) and single-use attestation nonces.
--
-- login_fail keeps all three rate-limit bucket hashes in one row, so a failed
-- login costs one write and the counters stay exact. The hashes are keyed with
-- HMAC using SESSION_SECRET, exactly like attempt_log; no plaintext is stored.
CREATE TABLE IF NOT EXISTS login_fail (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  subject_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  account_hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_login_fail_ts ON login_fail(ts);
CREATE INDEX IF NOT EXISTS idx_login_fail_subject ON login_fail(subject_hash, ts);
CREATE INDEX IF NOT EXISTS idx_login_fail_ip ON login_fail(ip_hash, ts);
CREATE INDEX IF NOT EXISTS idx_login_fail_account ON login_fail(account_hash, ts);

-- A nonce is inserted once when a claim/resume proof is checked. The primary
-- key rejects a replay with a UNIQUE constraint; expired rows are removed by the
-- weekly cron together with the other audit tables.
CREATE TABLE IF NOT EXISTS attestation_nonce (
  jti TEXT PRIMARY KEY,
  siswa_id INTEGER NOT NULL,
  purpose TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attestation_nonce_expires ON attestation_nonce(expires_at);
