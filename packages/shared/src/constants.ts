export const APP_NAME = "UjianKu";
export const ADMIN_NAME = "AdminUjian";
export const APP_TAGLINE = "Ulangan harian yang aman dan terkendali";
export const ADMIN_TAGLINE = "Panggung guru: kelola ulangan, awasi, arsipkan";

export const TOKEN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const TOKEN_LENGTH = 6;
export const BACKUP_TOKEN_LENGTH = 8;

export const EXAM_DURATION_MIN = 1;
export const EXAM_DURATION_MAX = 180;

export const HEARTBEAT_DEFAULT_SEC = 90;
export const HEARTBEAT_MIN_SEC = 60;
export const HEARTBEAT_MAX_SEC = 180;
export const HEARTBEAT_JITTER = 0.1;

export const MONITOR_POLL_SEC = 15;
export const WARNING_POPUP_SEC = 60;
export const WARNING_BUTTON_LOCK_SEC = 5;

export const OFFLINE_TOLERANCE_DEFAULT_SEC = 300;
export const OFFLINE_TOLERANCE_MIN_SEC = 60;
export const OFFLINE_TOLERANCE_MAX_SEC = 1800;
export const GRACE_SUBMIT_DEFAULT_SEC = 120;
export const GRACE_SUBMIT_MIN_SEC = 0;
export const GRACE_SUBMIT_MAX_SEC = 600;

export const MAX_EXIT_FORCED_DEFAULT = 3;
export const MIN_BATTERY_DEFAULT = 20;
export const BLOCK_BATTERY_BELOW = 10;
export const MAX_BACKUP_TOKEN_DEFAULT = 3;

export const RATE_LIMIT_MAX_FAILURES = 5;
export const RATE_LIMIT_WINDOW_SEC = 600;

export const ADMIN_SESSION_HOURS = 12;
export const STUDENT_SESSION_HOURS = 8;
export const ADMIN_IDLE_MINUTES = 30;

export const CLOCK_TAMPER_THRESHOLD_SEC = 90;
export const CLOCK_TAMPER_LOG_INTERVAL_SEC = 300;

export const EXTRA_TIME_MIN_MINUTES = 1;
export const EXTRA_TIME_MAX_MINUTES = 3;
export const EXTRA_TIME_MAX_PER_SESI = 1;

export const EVENT_BATCH_MAX = 50;
export const KDF_INFO = "ujianku-link-v1";

export const TOKEN_HINT_MASK = "••••••";
export const BACKUP_TOKEN_HINT_MASK = "••••••••";

export const UMUM_JURUSAN_KODE = "UMUM";
export const UMUM_JURUSAN_NAMA = "Umum";

export const WIB_OFFSET_MINUTES = 7 * 60;

export const SETTING_KEYS = [
  "heartbeat_sec",
  "offline_tolerance_sec",
  "grace_submit_sec",
  "max_exit_forced",
  "strict_ca_block",
  "strict_root_block",
  "min_battery_to_start",
  "max_backup_token_per_sesi",
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

export interface AppSettings {
  heartbeat_sec: number;
  offline_tolerance_sec: number;
  grace_submit_sec: number;
  max_exit_forced: number;
  strict_ca_block: boolean;
  strict_root_block: boolean;
  min_battery_to_start: number;
  max_backup_token_per_sesi: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  heartbeat_sec: HEARTBEAT_DEFAULT_SEC,
  offline_tolerance_sec: OFFLINE_TOLERANCE_DEFAULT_SEC,
  grace_submit_sec: GRACE_SUBMIT_DEFAULT_SEC,
  max_exit_forced: MAX_EXIT_FORCED_DEFAULT,
  strict_ca_block: true,
  strict_root_block: true,
  min_battery_to_start: MIN_BATTERY_DEFAULT,
  max_backup_token_per_sesi: MAX_BACKUP_TOKEN_DEFAULT,
};
