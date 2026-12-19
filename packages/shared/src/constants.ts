export const ADMIN_NAME = "AdminUjian";
export const APP_TAGLINE = "Ujian harian yang aman dan terkendali";
export const ADMIN_TAGLINE = "Panggung guru: kelola ujian, awasi, arsipkan";

export const TOKEN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const TOKEN_LENGTH = 6;
export const BACKUP_TOKEN_LENGTH = 8;

export const HEARTBEAT_DEFAULT_SEC = 90;
export const HEARTBEAT_MIN_SEC = 60;
export const HEARTBEAT_MAX_SEC = 180;
export const HEARTBEAT_JITTER = 0.1;
export const MONITOR_POLL_SEC = 15;
export const WARNING_POPUP_SEC = 60;
export const WARNING_BUTTON_LOCK_SEC = 5;

/** Number of days an event_log row is kept before the weekly purge removes it. */
export const EVENT_RETENTION_DAYS = 30;

export const OFFLINE_TOLERANCE_DEFAULT_SEC = 300;
export const OFFLINE_TOLERANCE_MIN_SEC = 60;
export const OFFLINE_TOLERANCE_MAX_SEC = 1800;
/** Legacy APK <= v16 still reads this from claim/resume; the server no longer auto-submits. */
export const GRACE_SUBMIT_DEFAULT_SEC = 120;
export const GRACE_SUBMIT_MIN_SEC = 0;
export const GRACE_SUBMIT_MAX_SEC = 600;

/** Owner decision 7 Dec 2026: both limits are 1-3 with default 3. */
export const MAX_EXIT_FORCED_DEFAULT = 3;
export const MAX_EXIT_FORCED_MIN = 1;
export const MAX_EXIT_FORCED_MAX = 3;
export const MAX_BACKUP_TOKEN_DEFAULT = 3;
export const MAX_BACKUP_TOKEN_MIN = 1;
export const MAX_BACKUP_TOKEN_MAX = 3;

export const MIN_BATTERY_DEFAULT = 20;
export const BLOCK_BATTERY_BELOW = 10;

export const RATE_LIMIT_MAX_FAILURES = 5;
export const RATE_LIMIT_WINDOW_SEC = 600;
/**
 * Owner decision 18 Dec 2026: login failures are counted per account+IP, with
 * wide school-safe caps per IP and per account so one student cannot lock out
 * an entire NAT. Admin and student buckets stay separate.
 */
export const LOGIN_IP_MAX_FAILURES = 50;
export const LOGIN_ACCOUNT_MAX_FAILURES = 20;
/**
 * Wide cap for CLAIM failures per IP (all students behind one school NAT).
 * The per-student bucket is intentionally low (5), but a whole class typing
 * wrong tokens must not lock every other student out (owner decision 13 Dec 2026).
 */
export const RATE_LIMIT_CLAIM_IP_MAX_FAILURES = 30;

export const ADMIN_SESSION_HOURS = 12;
export const STUDENT_SESSION_HOURS = 8;
export const ADMIN_IDLE_MINUTES = 30;

/**
 * How many tokens one HTTP request may create. Activation, the manual button and
 * the admin SPA generate tokens in batches of this size so a class with hundreds
 * of students cannot exceed the Workers free-tier CPU budget in one call.
 */
export const EXAM_TOKEN_BATCH_MAX = 40;

export const ATTESTATION_PACKAGE_NAME = "id.smk.ujianku";
/** SHA-256 of the APK signing certificate (public; also pinned in native resources). */
export const ATTESTATION_SIGNING_CERT_SHA256 =
  "6490a63a58e7e271bb8aeacfbcac69e18d103a59a230791d19bb892bd7ee74b4";
/** Lifetime of the signed challenge embedded in the hardware attestation key. */
export const ATTESTATION_NONCE_TTL_SEC = 180;

export const CLOCK_TAMPER_THRESHOLD_SEC = 90;
export const CLOCK_TAMPER_LOG_INTERVAL_SEC = 300;

export const EXTRA_TIME_MIN_MINUTES = 1;
export const EXTRA_TIME_MAX_MINUTES = 3;

export const EVENT_BATCH_MAX = 50;
export const KDF_INFO = "ujianku-link-v1";

export const UMUM_JURUSAN_KODE = "UMUM";
export const UMUM_JURUSAN_NAMA = "Umum";

export const WIB_OFFSET_MINUTES = 7 * 60;

/**
 * How strict the device-integrity check is (owner decision 8 Dec 2026).
 * The server owns the thresholds; changing the mode never needs a new APK.
 *
 * LONGGAR   root/CA only warn, even strong device evidence needs a high score;
 * SEIMBANG  default: strong evidence blocks, ambiguous evidence only flags;
 * KETAT     lower thresholds and root/CA always block.
 */
export const DEVICE_CHECK_MODES = ["LONGGAR", "SEIMBANG", "KETAT"] as const;
export type DeviceCheckMode = (typeof DEVICE_CHECK_MODES)[number];

export const DEVICE_CHECK_MODE_LABELS: Record<DeviceCheckMode, string> = {
  LONGGAR: "Longgar",
  SEIMBANG: "Seimbang",
  KETAT: "Ketat",
};

export const DEVICE_CHECK_MODE_HINTS: Record<DeviceCheckMode, string> = {
  LONGGAR:
    "Hanya blokir bukti yang sangat kuat. Sertifikat pengguna hanya diperingatkan (tidak diblokir); kejanggalan perangkat tetap dinilai lewat skor risiko. Paling aman untuk siswa jujur.",
  SEIMBANG:
    "Bukti kuat diblokir; kejanggalan kecil hanya ditandai untuk pengawas. Pilihan bawaan.",
  KETAT:
    "Ambang lebih rendah dan root/sertifikat pengguna diblokir. Paling menekan kecurangan, risiko salah blokir lebih besar.",
};

export interface AppSettings {
  heartbeat_sec: number;
  offline_tolerance_sec: number;
  grace_submit_sec: number;
  max_exit_forced: number;
  /** Device-integrity strictness; single source of the device-check policy. */
  device_check_mode: DeviceCheckMode;
  min_battery_to_start: number;
  max_backup_token_per_sesi: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  heartbeat_sec: HEARTBEAT_DEFAULT_SEC,
  offline_tolerance_sec: OFFLINE_TOLERANCE_DEFAULT_SEC,
  grace_submit_sec: GRACE_SUBMIT_DEFAULT_SEC,
  max_exit_forced: MAX_EXIT_FORCED_DEFAULT,
  device_check_mode: "SEIMBANG",
  min_battery_to_start: MIN_BATTERY_DEFAULT,
  max_backup_token_per_sesi: MAX_BACKUP_TOKEN_DEFAULT,
};
