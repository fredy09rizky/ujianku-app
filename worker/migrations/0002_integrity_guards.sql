-- Referential integrity guards (PLAN 5, DECISIONS 2026-11-30 "hapus data ditolak").
--
-- SQLite cannot add a foreign key to an existing table without rebuilding it, and
-- rebuilding every table on a live exam database is risky. Triggers give the same
-- protection: a parent row cannot be deleted while children still reference it.
--
-- The application already checks this before deleting (admin/master.ts); these
-- triggers are defence in depth so a future code path cannot create orphans.

CREATE TRIGGER IF NOT EXISTS trg_jurusan_delete_guard
BEFORE DELETE ON jurusan
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM kelas WHERE jurusan_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'FOREIGN KEY: jurusan masih punya kelas');
END;

CREATE TRIGGER IF NOT EXISTS trg_kelas_delete_guard
BEFORE DELETE ON kelas
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM siswa WHERE kelas_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'FOREIGN KEY: kelas masih punya siswa');
END;

CREATE TRIGGER IF NOT EXISTS trg_siswa_delete_guard
BEFORE DELETE ON siswa
FOR EACH ROW
WHEN EXISTS (SELECT 1 FROM sesi_ujian WHERE siswa_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'FOREIGN KEY: siswa punya riwayat ujian');
END;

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

-- Indexes for the guard lookups and for monitor/berita-acara filters added later.
CREATE INDEX IF NOT EXISTS idx_sesi_token ON sesi_ujian(token_id);
CREATE INDEX IF NOT EXISTS idx_event_siswa_ts ON event_log(siswa_id, ts);
CREATE INDEX IF NOT EXISTS idx_ujian_created_by ON ujian(created_by);
CREATE INDEX IF NOT EXISTS idx_siswa_kelas ON siswa(kelas_id);
CREATE INDEX IF NOT EXISTS idx_kelas_jurusan ON kelas(jurusan_id);
