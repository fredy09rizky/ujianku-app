-- Google key-attestation certificate revocation list (CRL), refreshed by the
-- 6-hour Cron Trigger and read by claim/resume through an isolate cache.
-- Only revoked/suspended serial numbers are stored (newline separated, lowercase
-- hex without leading zeros) so the claim path is a cheap Set lookup.
CREATE TABLE IF NOT EXISTS attestation_crl (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  serials TEXT NOT NULL,
  jumlah INTEGER NOT NULL,
  fetched_at TEXT NOT NULL
);
