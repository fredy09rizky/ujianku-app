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
  /**
   * The device could not be examined at all (e.g. the CA keystore was unreadable).
   * Distinct from a block: nothing was refused, so labelling it as a block would
   * mislead the teacher (audit #76).
   */
  "PREFLIGHT_TAK_LENGKAP",
  /**
   * The device check found suspicious-but-not-conclusive evidence (APK v11+).
   * The student may still take the exam; the teacher gets a visible marker and
   * the audit detail carries the compact reason list and risk score.
   */
  "PERANGKAT_MENCURIGAKAN",
  "INTEGRITAS_BLOKIR",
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
  "PREFLIGHT_TAK_LENGKAP",
  "PERANGKAT_MENCURIGAKAN",
  "INTEGRITAS_BLOKIR",
  "CLOCK_TAMPER",
  "GRACE_SUBMIT_OFFLINE",
  "KIOSK_EXIT_ATTEMPT",
  "TERKUNCI",
  "ADMIN_CANCEL",
  "HEARTBEAT_MISS",
] as const;

/**
 * Plain-Indonesian labels for the teacher-facing screens. These are DISPLAY text
 * only: the event type keys are part of the API/audit contract and must never be
 * renamed. Avoid developer jargon (heartbeat, pinning, grace submit) here.
 */
export const EVENT_LABELS: Record<EventType, string> = {
  LOGIN_SISWA: "Siswa masuk",
  LOGIN_GANTI_PERANGKAT: "Masuk dari perangkat lain",
  LOGIN_DITOLAK_SESI_AKTIF: "Masuk ditolak karena ujian berjalan di perangkat lain",
  CLAIM_SUCCESS: "Token dipakai untuk mulai ujian",
  CLAIM_GAGAL: "Percobaan memakai token gagal",
  EXIT_FORCED: "Keluar dari aplikasi ujian",
  RETURN_KE_APLIKASI: "Kembali ke aplikasi ujian",
  MULTI_WINDOW: "Layar terbagi atau ada aplikasi lain di atas ujian",
  SCREENSHOT_ATTEMPT: "Percobaan tangkap layar",
  EMULATOR_BLOKIR: "Emulator ditolak",
  ROOT_BLOKIR: "HP root ditolak",
  USER_CA_BLOKIR: "Sertifikat pengguna ditolak",
  PREFLIGHT_TAK_LENGKAP: "Pemeriksaan perangkat tidak lengkap",
  PERANGKAT_MENCURIGAKAN: "Pemeriksaan perangkat mencurigakan",
  INTEGRITAS_BLOKIR: "Pemeriksaan keamanan perangkat gagal",
  SIGNATURE_BLOKIR: "Tanda tangan aplikasi tidak sah",
  CLOCK_TAMPER: "Jam HP tidak sesuai jam server",
  OFFLINE_MULAI: "Koneksi internet terputus",
  OFFLINE_SELESAI: "Koneksi internet tersambung lagi",
  GRACE_SUBMIT_OFFLINE: "Jawaban terkirim terlambat setelah offline",
  KIOSK_PINNED: "Layar ujian dikunci",
  KIOSK_NOT_SUPPORTED: "HP tidak mendukung kunci layar",
  KIOSK_EXIT_ATTEMPT: "Percobaan melepas kunci layar",
  EXTRA_TIME_DIBERIKAN: "Waktu tambahan diberikan guru",
  BACKUP_DITERBITKAN: "Token cadangan diberikan guru",
  BACKUP_DIGUNAKAN: "Token cadangan dipakai",
  SELESAI_MANUAL: "Ujian diselesaikan siswa",
  SELESAI_AUTO: "Ujian selesai otomatis",
  WAKTU_HABIS: "Waktu ujian habis",
  TERKUNCI: "Ujian terkunci",
  ADMIN_CANCEL: "Ujian dibatalkan guru",
  ADMIN_ACTION: "Tindakan guru",
  HEARTBEAT_MISS: "Aplikasi berhenti mengirim kabar",
};

export function isRedFlagEvent(type: string): boolean {
  return (RED_FLAG_EVENT_TYPES as readonly string[]).includes(type);
}

export function isClientEventType(value: string): value is ClientEventType {
  return (CLIENT_EVENT_TYPES as readonly string[]).includes(value);
}
