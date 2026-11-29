export const EVENT_TYPES = [
  "LOGIN_SISWA",
  "LOGIN_GANTI_PERANGKAT",
  "LOGIN_DITOLAK_SESI_AKTIF",
  "CLAIM_SUCCESS",
  "CLAIM_GAGAL",
  "EXIT_FORCED",
  "RETURN_KE_APLIKASI",
  "MULTI_WINDOW",
  "SCREENSHOT_ATTEMPT",
  "EMULATOR_BLOKIR",
  "ROOT_BLOKIR",
  "USER_CA_BLOKIR",
  "SIGNATURE_BLOKIR",
  "CLOCK_TAMPER",
  "OFFLINE_MULAI",
  "OFFLINE_SELESAI",
  "GRACE_SUBMIT_OFFLINE",
  "KIOSK_PINNED",
  "KIOSK_NOT_SUPPORTED",
  "KIOSK_EXIT_ATTEMPT",
  "EXTRA_TIME_DIBERIKAN",
  "BACKUP_DITERBITKAN",
  "BACKUP_DIGUNAKAN",
  "SELESAI_MANUAL",
  "SELESAI_AUTO",
  "WAKTU_HABIS",
  "TERKUNCI",
  "ADMIN_CANCEL",
  "ADMIN_ACTION",
  "HEARTBEAT_MISS",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

/** Event types the mobile app is allowed to report. Everything else is server-authored. */
export const CLIENT_EVENT_TYPES = [
  "EXIT_FORCED",
  "RETURN_KE_APLIKASI",
  "MULTI_WINDOW",
  "SCREENSHOT_ATTEMPT",
  "CLOCK_TAMPER",
  "OFFLINE_MULAI",
  "OFFLINE_SELESAI",
  "GRACE_SUBMIT_OFFLINE",
  "KIOSK_PINNED",
  "KIOSK_NOT_SUPPORTED",
  "KIOSK_EXIT_ATTEMPT",
] as const;

export type ClientEventType = (typeof CLIENT_EVENT_TYPES)[number];

/** Event types that must surface as a red flag on the teacher monitor. */
export const RED_FLAG_EVENT_TYPES = [
  "EXIT_FORCED",
  "MULTI_WINDOW",
  "SCREENSHOT_ATTEMPT",
  "EMULATOR_BLOKIR",
  "ROOT_BLOKIR",
  "USER_CA_BLOKIR",
  "SIGNATURE_BLOKIR",
  "CLOCK_TAMPER",
  "GRACE_SUBMIT_OFFLINE",
  "KIOSK_EXIT_ATTEMPT",
  "TERKUNCI",
  "ADMIN_CANCEL",
  "HEARTBEAT_MISS",
] as const;

export type RedFlagEventType = (typeof RED_FLAG_EVENT_TYPES)[number];

/** Events that are audit-worthy but are not red flags on their own. */
export const WARNING_EVENT_TYPES = [
  "OFFLINE_MULAI",
  "OFFLINE_SELESAI",
  "BACKUP_DIGUNAKAN",
  "BACKUP_DITERBITKAN",
  "EXTRA_TIME_DIBERIKAN",
  "KIOSK_PINNED",
  "KIOSK_NOT_SUPPORTED",
] as const;

export const EVENT_LABELS: Record<EventType, string> = {
  LOGIN_SISWA: "Login siswa",
  LOGIN_GANTI_PERANGKAT: "Login ganti perangkat",
  LOGIN_DITOLAK_SESI_AKTIF: "Login ditolak: sesi aktif",
  CLAIM_SUCCESS: "Token berhasil dipakai",
  CLAIM_GAGAL: "Token gagal dipakai",
  EXIT_FORCED: "Keluar paksa",
  RETURN_KE_APLIKASI: "Kembali ke aplikasi",
  MULTI_WINDOW: "Split-screen / multi-window",
  SCREENSHOT_ATTEMPT: "Percobaan tangkapan layar",
  EMULATOR_BLOKIR: "Emulator diblokir",
  ROOT_BLOKIR: "Root diblokir",
  USER_CA_BLOKIR: "Sertifikat pengguna diblokir",
  SIGNATURE_BLOKIR: "Tanda tangan APK tidak valid",
  CLOCK_TAMPER: "Jam perangkat berubah",
  OFFLINE_MULAI: "Mulai offline",
  OFFLINE_SELESAI: "Selesai offline",
  GRACE_SUBMIT_OFFLINE: "Grace submit offline",
  KIOSK_PINNED: "Layar terkunci (pinning aktif)",
  KIOSK_NOT_SUPPORTED: "Pinning layar tidak tersedia",
  KIOSK_EXIT_ATTEMPT: "Percobaan keluar saat layar terkunci",
  EXTRA_TIME_DIBERIKAN: "Waktu tambahan diberikan",
  BACKUP_DITERBITKAN: "Token cadangan diterbitkan",
  BACKUP_DIGUNAKAN: "Token cadangan digunakan",
  SELESAI_MANUAL: "Selesai manual",
  SELESAI_AUTO: "Selesai otomatis",
  WAKTU_HABIS: "Waktu habis",
  TERKUNCI: "Sesi terkunci",
  ADMIN_CANCEL: "Dibatalkan admin",
  ADMIN_ACTION: "Aksi admin",
  HEARTBEAT_MISS: "Heartbeat hilang",
};

export function isRedFlagEvent(type: string): boolean {
  return (RED_FLAG_EVENT_TYPES as readonly string[]).includes(type);
}

export function isEventType(value: string): value is EventType {
  return (EVENT_TYPES as readonly string[]).includes(value);
}

export function isClientEventType(value: string): value is ClientEventType {
  return (CLIENT_EVENT_TYPES as readonly string[]).includes(value);
}
