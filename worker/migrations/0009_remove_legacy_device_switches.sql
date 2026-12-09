-- Device-check policy cleanup (DECISIONS 2026-12-09).
--
-- `device_check_mode` (Longgar/Seimbang/Ketat) replaced the two legacy boolean
-- switches. The worker no longer reads them, so the orphan rows are deleted to
-- keep the `settings` table equal to the real contract and to prevent a D1
-- console reader from mistaking them for active policy.
--
-- Idempotent: DELETE affects zero rows when the keys are absent or this file is
-- re-applied during local development.
DELETE FROM settings WHERE key IN ('strict_ca_block', 'strict_root_block');
