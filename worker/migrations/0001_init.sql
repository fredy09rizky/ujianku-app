-- UjianKu initial schema (PLAN section 5).
-- All timestamps are UTC ISO-8601 strings.

CREATE TABLE IF NOT EXISTS jurusan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kode TEXT NOT NULL UNIQUE,
  nama TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kelas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jurusan_id INTEGER NOT NULL REFERENCES jurusan(id),
  tingkat INTEGER NOT NULL,
  nama TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(jurusan_id, tingkat, nama)
);

CREATE TABLE IF NOT EXISTS siswa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  pw_hash TEXT NOT NULL,
  nama_display TEXT NOT NULL,
  kelas_id INTEGER NOT NULL REFERENCES kelas(id),
  status TEXT NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF','NONAKTIF')),
  last_device_fp TEXT,
  active_session_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  pw_hash TEXT NOT NULL,
  nama_display TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'ADMIN' CHECK (role IN ('OWNER','ADMIN')),
  active_session_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ujian (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  judul TEXT NOT NULL,
  mapel TEXT NOT NULL,
  kelas_ids TEXT NOT NULL,
  link_ciphertext TEXT NOT NULL,
  link_wrapped_dek TEXT NOT NULL,
  link_iv TEXT NOT NULL,
  link_tag TEXT NOT NULL,
  durasi_menit INTEGER NOT NULL CHECK (durasi_menit BETWEEN 1 AND 180),
  window_start TEXT NOT NULL,
  window_end TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAF' CHECK (status IN ('DRAF','AKTIF','SELESAI','DIBATALKAN')),
  created_by INTEGER NOT NULL REFERENCES admin(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ujian_id INTEGER NOT NULL REFERENCES ujian(id),
  siswa_id INTEGER NOT NULL REFERENCES siswa(id),
  token_hmac TEXT NOT NULL UNIQUE,
  token_plain_enc TEXT,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_token_ujian ON token(ujian_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_token_ujian_siswa ON token(ujian_id, siswa_id);

CREATE TABLE IF NOT EXISTS sesi_ujian (
  id TEXT PRIMARY KEY,
  token_id INTEGER NOT NULL REFERENCES token(id),
  siswa_id INTEGER NOT NULL REFERENCES siswa(id),
  ujian_id INTEGER NOT NULL REFERENCES ujian(id),
  device_fp TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'BERJALAN' CHECK (status IN ('BERJALAN','TERPUTUS','TERKUNCI','SELESAI','WAKTU_HABIS','DIBATALKAN')),
  exit_forced_count INTEGER NOT NULL DEFAULT 0,
  extra_time_sec INTEGER NOT NULL DEFAULT 0,
  last_beat_at TEXT,
  finished_at TEXT,
  finish_mode TEXT CHECK (finish_mode IS NULL OR finish_mode IN ('MANUAL','AUTO','EXPIRED','LOCKED','ADMIN_CANCEL')),
  submitted_detected INTEGER NOT NULL DEFAULT 0 CHECK (submitted_detected IN (0,1)),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sesi_ujian ON sesi_ujian(ujian_id);
CREATE INDEX IF NOT EXISTS idx_sesi_status ON sesi_ujian(status);
CREATE INDEX IF NOT EXISTS idx_sesi_siswa_ujian ON sesi_ujian(siswa_id, ujian_id);

CREATE TABLE IF NOT EXISTS token_cadangan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sesi_id TEXT NOT NULL REFERENCES sesi_ujian(id),
  token_hmac TEXT NOT NULL UNIQUE,
  issued_by INTEGER NOT NULL REFERENCES admin(id),
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_token_cadangan_sesi ON token_cadangan(sesi_id);

CREATE TABLE IF NOT EXISTS event_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sesi_id TEXT,
  siswa_id INTEGER,
  ujian_id INTEGER,
  ts TEXT NOT NULL,
  type TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_event_sesi ON event_log(sesi_id);
CREATE INDEX IF NOT EXISTS idx_event_ujian_ts ON event_log(ujian_id, ts);
CREATE INDEX IF NOT EXISTS idx_event_type_ts ON event_log(type, ts);

CREATE TABLE IF NOT EXISTS attempt_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  username_or_token_hint TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('LOGIN','CLAIM')),
  ts TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attempt_ip_ts ON attempt_log(ip_hash, ts);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES ('heartbeat_sec', '90');
INSERT OR IGNORE INTO settings (key, value) VALUES ('offline_tolerance_sec', '300');
INSERT OR IGNORE INTO settings (key, value) VALUES ('grace_submit_sec', '120');
INSERT OR IGNORE INTO settings (key, value) VALUES ('max_exit_forced', '3');
INSERT OR IGNORE INTO settings (key, value) VALUES ('strict_ca_block', 'true');
INSERT OR IGNORE INTO settings (key, value) VALUES ('strict_root_block', 'true');
INSERT OR IGNORE INTO settings (key, value) VALUES ('min_battery_to_start', '20');
INSERT OR IGNORE INTO settings (key, value) VALUES ('max_backup_token_per_sesi', '3');
