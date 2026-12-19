import type { EventType } from "./events";
import { deviceFlagLabel, type EventRow } from "./types";

/**
 * Human-readable rendering of `event_log.detail` for the Aktivitas page, CSV
 * export and printed berita acara. Lives in shared so all three surfaces show
 * the same Indonesian wording instead of one of them leaking raw JSON.
 *
 * The audit column is evidence, so unknown shapes are still shown, but every
 * shape the server actually writes is translated to Indonesian first. Raw JSON
 * (or English enum values) must never be the first thing a teacher reads.
 */

type Detail = Record<string, unknown>;

const FINISH_MODE_LABELS: Record<string, string> = {
  MANUAL: "Selesai manual",
  AUTO: "Selesai otomatis",
  EXPIRED: "Waktu habis",
  LOCKED: "Terkunci karena keluar paksa",
  ADMIN_CANCEL: "Dibatalkan guru",
};

const REASON_LABELS: Record<string, string> = {
  TOKEN_TIDAK_DITEMUKAN: "Token tidak ditemukan",
  TOKEN_BUKAN_MILIK: "Token bukan milik siswa ini",
  TOKEN_SUDAH_DIPAKAI: "Token sudah dipakai",
  TOKEN_SEDANG_DIPROSES: "Token sedang diproses",
  UJIAN_TIDAK_DITEMUKAN: "Ujian tidak ditemukan",
  DI_LUAR_JADWAL: "Di luar jadwal ujian",
  DEVICE_BERBEDA: "Ujian masih berjalan di perangkat lain",
  MULTI_WINDOW_SPLIT: "Layar terbagi",
  BACKUP_TOKEN_SALAH: "Token cadangan salah",
  APK_TIDAK_ASLI: "Tanda tangan APK tidak sah",
  INTEGRITY_DATA_KOSONG: "Bukti pemeriksaan perangkat tidak dikirim",
  INTEGRITY_NONCE_TIDAK_VALID: "Tantangan pemeriksaan kedaluwarsa atau tidak valid",
  INTEGRITY_RANTAI_TIDAK_VALID: "Rantai sertifikat perangkat tidak valid",
  INTEGRITY_AKAR_TIDAK_DIPERCAYA: "Sertifikat root perangkat bukan milik Google",
  INTEGRITY_TANTANGAN_TIDAK_COCOK: "Tantangan pemeriksaan tidak cocok",
  INTEGRITY_APLIKASI_TIDAK_COCOK: "Paket atau tanda tangan aplikasi tidak cocok",
  INTEGRITY_PERANGKAT_TIDAK_LOLOS: "Perangkat tidak dalam kondisi aman (root/bootloader terbuka)",
  INTEGRITY_TANDA_TANGAN_TIDAK_VALID: "Tanda tangan bukti perangkat tidak valid",
  INTEGRITY_SERTIFIKAT_DICABUT: "Sertifikat perangkat sudah dicabut Google",
  INTEGRITY_FORMAT_TIDAK_VALID: "Format bukti perangkat tidak valid",
  INTEGRITY_TIDAK_DIDUKUNG: "HP tidak mendukung key attestation hardware",
  INTEGRITY_KONFIGURASI: "Konfigurasi verifikasi server belum lengkap",
};

const VIA_LABELS: Record<string, string> = {
  SPLIT: "layar terbagi",
  FLOATING: "aplikasi mengambang",
  UNPIN: "kunci layar dilepas",
  UNPIN_BACKGROUND: "keluar saat kunci layar",
  USER_LEAVE: "meninggalkan layar ujian",
  REPIN: "mengunci ulang layar",
  CONFIRM: "dikonfirmasi siswa",
  NETWORK_PANEL: "membuka panel jaringan",
};

const STAGE_LABELS: Record<string, string> = {
  PREFLIGHT: "saat pemeriksaan",
  CLAIM: "saat mulai ujian",
  HEARTBEAT: "selama ujian",
  FINISH: "saat selesai",
};

const ADMIN_ACTION_LABELS: Record<string, string> = {
  UBAH_SETTINGS: "Pengaturan ujian diubah",
  BUAT_SISWA: "Siswa dibuat",
  UBAH_SISWA: "Data siswa diubah",
  RESET_PASSWORD_SISWA: "Password siswa direset",
  HAPUS_SISWA: "Siswa dihapus",
  IMPOR_SISWA: "Impor siswa",
  BUAT_JURUSAN: "Jurusan dibuat",
  UBAH_JURUSAN: "Jurusan diubah",
  HAPUS_JURUSAN: "Jurusan dihapus",
  BUAT_KELAS: "Kelas dibuat",
  UBAH_KELAS: "Kelas diubah",
  HAPUS_KELAS: "Kelas dihapus",
  BATALKAN_UJIAN: "Ujian dibatalkan",
  BUAT_UJIAN: "Ujian dibuat",
  UBAH_JADWAL_UJIAN: "Jadwal ujian digeser",
  AKTIFKAN_UJIAN: "Ujian diaktifkan",
  UBAH_UJIAN: "Ujian diubah",
  HAPUS_UJIAN: "Ujian dihapus",
  BUAT_AKUN_GURU: "Akun guru dibuat",
  RESET_PASSWORD_GURU: "Password guru direset",
  UBAH_AKUN_GURU: "Akun guru diubah",
  HAPUS_AKUN_GURU: "Akun guru dihapus",
  BUAT_TOKEN_MANUAL: "Token ujian dibuat manual",
  GANTI_PASSWORD_SENDIRI: "Password sendiri diubah",
};

const DETAIL_KEY_LABELS: Record<string, string> = {
  finish_mode: "Mode selesai",
  exit_forced_count: "Keluar paksa",
  reason: "Alasan",
  via: "Cara",
  stage: "Tahap",
  duration_ms: "Durasi",
  duration_sec: "Durasi",
  offset_sec: "Selisih jam",
  grace_sec: "Batas tenggang",
  gap_sec: "Jeda",
  menit: "Tambahan",
  action: "Tindakan",
  fields: "Pengaturan diubah",
  jumlah: "Jumlah",
  sesi_dibatalkan: "Sesi dibatalkan",
  token_dibuat: "Token dibuat",
  token_dibuat_manual: "Token dibuat",
  geser_ends_at: "Pergeseran jadwal",
  whitelisted: "Daftar izin",
  bagian: "Bagian",
  device_changed: "Perangkat berganti",
  submitted_detected: "Jawaban terkirim terdeteksi",
  backup_token_id: "Token cadangan",
  token_id: "Token",
  oleh_admin: "Admin",
  issued_by: "Diterbitkan oleh",
  admin_id: "Akun guru",
  jurusan_id: "Jurusan",
  kelas_id: "Kelas",
  kode: "Kode",
  nama: "Nama",
  tingkat: "Tingkat",
  status: "Status akun",
  kelas_diubah: "Kelas diubah",
  nama_display: "Nama",
  judul: "Judul",
  mapel: "Mapel",
  username: "Username",
};

const DEVICE_DETAIL_TYPES = new Set([
  "PERANGKAT_MENCURIGAKAN",
  "EMULATOR_BLOKIR",
  "ROOT_BLOKIR",
]);

function parseDetail(raw: string | null): Detail | null {
  if (raw === null) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Detail)
      : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function durationLabel(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) {
    return `${total} dtk`;
  }
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${minutes} mnt` : `${minutes} mnt ${rest} dtk`;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function formatValue(key: string, value: unknown): string | null {
  if (key === "finish_mode" && typeof value === "string") {
    return FINISH_MODE_LABELS[value] ?? value;
  }
  if (key === "reason" && typeof value === "string") {
    return REASON_LABELS[value] ?? value;
  }
  if (key === "via" && typeof value === "string") {
    return VIA_LABELS[value] ?? value;
  }
  if (key === "stage" && typeof value === "string") {
    return STAGE_LABELS[value] ?? value;
  }
  if (key === "duration_ms") {
    const valueNumber = number(value);
    return valueNumber === null ? null : durationLabel(valueNumber / 1000);
  }
  if (key === "duration_sec" || key === "gap_sec") {
    const valueNumber = number(value);
    return valueNumber === null ? null : durationLabel(valueNumber);
  }
  if (key === "offset_sec" || key === "grace_sec") {
    const valueNumber = number(value);
    return valueNumber === null ? null : `${Math.round(valueNumber)} dtk`;
  }
  if (key === "menit") {
    const valueNumber = number(value);
    return valueNumber === null ? null : `${Math.round(valueNumber)} menit`;
  }
  if (key === "geser_ends_at") {
    const valueNumber = number(value);
    if (valueNumber === null) {
      return null;
    }
    const minutes = Math.round(valueNumber / 60_000);
    return `${minutes > 0 ? "+" : ""}${minutes} menit`;
  }
  if (key === "whitelisted") {
    return value === true ? "aktif" : value === false ? "tidak" : null;
  }
  if (typeof value === "boolean") {
    return value ? "Ya" : "Tidak";
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return stringList(value).join(", ") || null;
  }
  if (typeof value === "object" && value !== null) {
    return "tercatat";
  }
  return null;
}

function formatGeneric(detail: Detail): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(detail)) {
    const label = DETAIL_KEY_LABELS[key] ?? key;
    const formatted = formatValue(key, value);
    if (formatted !== null) {
      parts.push(`${label}: ${formatted}`);
    }
  }
  return parts.length > 0 ? parts.join(" · ") : "-";
}

function formatDeviceDetail(detail: Detail): string | null {
  const skor = number(detail.skor);
  if (skor === null) {
    return null;
  }
  const labels = stringList(detail.flags).map(deviceFlagLabel);
  return `Skor ${Math.round(skor)}${labels.length > 0 ? `: ${labels.join(", ")}` : ""}`;
}

function formatAdminAction(detail: Detail): string {
  const action = text(detail.action);
  const base = action ? (ADMIN_ACTION_LABELS[action] ?? null) : null;
  if (!base) {
    return formatGeneric(detail);
  }
  const extras: string[] = [];
  const username = text(detail.username);
  const judul = text(detail.judul);
  const mapel = text(detail.mapel);
  const nama = text(detail.nama_display) ?? text(detail.nama);
  const kode = text(detail.kode);
  const jurusanId = number(detail.jurusan_id);
  const kelasId = number(detail.kelas_id);
  const jumlah = number(detail.jumlah);
  const sesi = number(detail.sesi_dibatalkan);
  const manualToken =
    number(detail.token_dibuat_manual) ?? (action === "BUAT_TOKEN_MANUAL" ? jumlah : null);
  const token = number(detail.token_dibuat) ?? manualToken;
  const adminId = number(detail.admin_id);
  if (username) {
    extras.push(username);
  } else if (judul) {
    extras.push(mapel ? `${judul} (${mapel})` : judul);
  } else if (nama) {
    extras.push(nama);
    if (kode) {
      extras.push(kode);
    }
  } else if (kelasId !== null) {
    extras.push(`kelas #${kelasId}`);
  } else if (jurusanId !== null) {
    extras.push(`jurusan #${jurusanId}`);
  } else if (adminId !== null) {
    extras.push(`akun #${adminId}`);
  }
  if (jumlah !== null && action !== "BUAT_TOKEN_MANUAL") {
    extras.push(`${jumlah} baris`);
  }
  if (sesi !== null) {
    extras.push(`${sesi} sesi`);
  }
  if (token !== null) {
    extras.push(`${token} token`);
  }
  if (action === "UBAH_JADWAL_UJIAN") {
    const shifted = formatValue("geser_ends_at", detail.geser_ends_at);
    if (shifted) {
      extras.push(shifted);
    }
  }
  return extras.length > 0 ? `${base}: ${extras.join(" · ")}` : base;
}

function combine(parts: Array<string | null>): string {
  return parts.filter((part): part is string => part !== null && part.length > 0).join(" · ");
}

export function formatEventDetail(type: EventType, rawDetail: string | null): string {
  const detail = parseDetail(rawDetail);
  if (detail === null) {
    return rawDetail ?? "-";
  }
  if (DEVICE_DETAIL_TYPES.has(type)) {
    return formatDeviceDetail(detail) ?? formatGeneric(detail);
  }

  switch (type) {
    case "MULTI_WINDOW": {
      const via = formatValue("via", detail.via);
      const stage = formatValue("stage", detail.stage);
      const duration = formatValue("duration_ms", detail.duration_ms);
      return combine([via, stage, duration]);
    }
    case "EXIT_FORCED": {
      const via = formatValue("via", detail.via);
      const duration = formatValue("duration_ms", detail.duration_ms);
      return combine([via, duration]);
    }
    case "RETURN_KE_APLIKASI":
      return formatValue("duration_ms", detail.duration_ms) ?? "-";
    case "CLOCK_TAMPER":
      return combine([
        formatValue("offset_sec", detail.offset_sec),
        formatValue("stage", detail.stage),
      ]);
    case "HEARTBEAT_MISS":
      return formatValue("gap_sec", detail.gap_sec) ?? "-";
    case "OFFLINE_SELESAI":
      return formatValue("duration_sec", detail.duration_sec) ?? "-";
    case "GRACE_SUBMIT_OFFLINE":
      return combine([
        formatValue("duration_sec", detail.duration_sec),
        formatValue("grace_sec", detail.grace_sec),
      ]);
    case "KIOSK_PINNED":
      return combine(["Layar ujian dikunci", formatValue("via", detail.via)]);
    case "KIOSK_NOT_SUPPORTED":
      return "HP tidak mendukung kunci layar";
    case "KIOSK_EXIT_ATTEMPT":
      return combine(["Percobaan melepas kunci layar", formatValue("via", detail.via)]);
    case "TERKUNCI": {
      const reason = formatValue("reason", detail.reason);
      if (reason) {
        return reason;
      }
      const count = number(detail.exit_forced_count);
      return count === null ? "-" : `Batas keluar paksa tercapai (${count}×)`;
    }
    case "EXTRA_TIME_DIBERIKAN":
      return formatValue("menit", detail.menit) ?? "-";
    case "BACKUP_DITERBITKAN": {
      const id = number(detail.backup_token_id);
      return id === null ? "Token cadangan diberikan pengawas" : `Token cadangan #${id} diberikan pengawas`;
    }
    case "BACKUP_DIGUNAKAN": {
      const id = number(detail.backup_token_id);
      return id === null ? "Token cadangan dipakai" : `Token cadangan #${id} dipakai`;
    }
    case "CLAIM_SUCCESS": {
      const id = number(detail.token_id);
      return id === null ? "Token diterima" : `Token #${id} diterima`;
    }
    case "CLAIM_GAGAL":
      return formatValue("reason", detail.reason) ?? "-";
    case "SELESAI_MANUAL":
    case "SELESAI_AUTO":
    case "WAKTU_HABIS": {
      const submitted = detail.submitted_detected;
      return combine([
        formatValue("finish_mode", detail.finish_mode),
        submitted === true
          ? "Jawaban terdeteksi terkirim"
          : submitted === false
            ? "Jawaban belum terdeteksi"
            : null,
      ]);
    }
    case "PREFLIGHT_TAK_LENGKAP":
      return text(detail.bagian) === "CA"
        ? "Pemeriksaan sertifikat gagal dijalankan"
        : formatGeneric(detail);
    case "SIGNATURE_BLOKIR":
      return formatValue("reason", detail.reason) ?? "-";
    case "INTEGRITAS_BLOKIR":
      return formatValue("reason", detail.reason) ?? "-";
    case "LOGIN_GANTI_PERANGKAT":
      return "Masuk dari perangkat berbeda";
    case "LOGIN_SISWA":
      return detail.device_changed === true ? "Perangkat berganti" : "Perangkat sama";
    case "LOGIN_DITOLAK_SESI_AKTIF":
      return formatValue("reason", detail.reason) ?? "-";
    case "ADMIN_ACTION":
      return formatAdminAction(detail);
    default:
      return formatGeneric(detail);
  }
}

/** Convenience wrapper for callers that already hold an `EventRow`. */
export function formatEventRow(row: EventRow): string {
  return formatEventDetail(row.type, row.detail);
}
