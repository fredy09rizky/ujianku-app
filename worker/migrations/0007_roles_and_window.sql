-- Owner decisions 7 Dec 2026.
--
-- 1. Guru accounts are limited to assigned classes and can be deactivated, so
--    `admin` needs a status column and a class assignment table.
-- 2. The exam duration input is removed: a student's deadline is the exam window
--    close, so `ujian.durasi_menit` is dead weight and must go. SQLite refuses
--    DROP COLUMN on a column used by a CHECK constraint, so the table is rebuilt
--    under a temporary name (same pattern as 0006).
--
-- D1 always enforces foreign keys inside one transaction, so the table can only be
-- dropped while token/sesi_ujian have no rows referencing it. REQUIRED ORDER for
-- an existing database: empty the business tables first (PANDUAN-DEPLOY §5.5a),
-- then apply this migration. A fresh database has no rows, so it applies cleanly.
-- Triggers that reference `ujian` are dropped first because SQLite re-validates
-- the whole schema when the table disappears, then recreated at the end.

PRAGMA defer_foreign_keys = ON;

DROP TRIGGER IF EXISTS trg_ujian_delete_guard;
DROP TRIGGER IF EXISTS trg_admin_delete_guard;

ALTER TABLE admin ADD COLUMN status TEXT NOT NULL DEFAULT 'AKTIF';

CREATE TABLE IF NOT EXISTS admin_kelas (
  admin_id INTEGER NOT NULL REFERENCES admin(id),
  kelas_id INTEGER NOT NULL REFERENCES kelas(id),
  PRIMARY KEY (admin_id, kelas_id)
);

CREATE INDEX IF NOT EXISTS idx_admin_kelas_kelas ON admin_kelas(kelas_id);

CREATE TABLE IF NOT EXISTS ujian_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  judul TEXT NOT NULL,
  mapel TEXT NOT NULL,
  kelas_ids TEXT NOT NULL,
  link_ciphertext TEXT NOT NULL,
  link_wrapped_dek TEXT NOT NULL,
  link_iv TEXT NOT NULL,
  link_tag TEXT NOT NULL,
  window_start TEXT NOT NULL,
  window_end TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAF' CHECK (status IN ('DRAF','AKTIF','SELESAI','DIBATALKAN')),
  created_by INTEGER NOT NULL REFERENCES admin(id),
  created_at TEXT NOT NULL
);

INSERT OR IGNORE INTO ujian_v2
  (id, judul, mapel, kelas_ids, link_ciphertext, link_wrapped_dek, link_iv, link_tag,
   window_start, window_end, status, created_by, created_at)
  SELECT id, judul, mapel, kelas_ids, link_ciphertext, link_wrapped_dek, link_iv, link_tag,
         window_start, window_end, status, created_by, created_at
  FROM ujian;

DROP TABLE ujian;

ALTER TABLE ujian_v2 RENAME TO ujian;

-- Indexes and guards owned by earlier migrations must exist on the rebuilt table.
CREATE INDEX IF NOT EXISTS idx_ujian_created_by ON ujian(created_by);

CREATE TRIGGER IF NOT EXISTS trg_ujian_delete_guard
BEFORE DELETE ON ujian
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM sesi_ujian WHERE ujian_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'FOREIGN KEY: ujian punya sesi');
END;

CREATE TRIGGER IF NOT EXISTS trg_admin_delete_guard
BEFORE DELETE ON admin
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM ujian WHERE created_by = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'FOREIGN KEY: admin membuat ujian');
END;

