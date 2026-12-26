import type { AppSettings } from "./constants";
import type { ExamPhase } from "./exam";
import type { ErrorCode } from "./errors";
import type { EventType } from "./events";

export type Role = "OWNER" | "ADMIN" | "SISWA";
export type AdminRole = "OWNER" | "ADMIN";
export type AdminStatus = "AKTIF" | "NONAKTIF";
export type SiswaStatus = "AKTIF" | "NONAKTIF";
export type UjianStatus = "DRAF" | "AKTIF" | "SELESAI" | "DIBATALKAN";
export type SesiStatus =
  | "BERJALAN"
  | "TERPUTUS"
  | "TERKUNCI"
  | "SELESAI"
  | "WAKTU_HABIS"
  | "DIBATALKAN";
export type EffectiveSesiStatus = SesiStatus | "BELUM_MULAI";
/**
 * How the Android window is currently shown. Reportable by the client on
 * preflight/claim/heartbeat/finish so the server can enforce the owner's
 * split-screen policy (split-screen locks the session immediately).
 */
export type WindowState = "SAFE" | "SPLIT" | "FLOATING";
export type FinishMode = "MANUAL" | "AUTO" | "EXPIRED" | "LOCKED" | "ADMIN_CANCEL";
export type PreflightBlockReason =
  | "EMULATOR"
  | "ROOT"
  | "CA_USER"
  | "SIGNATURE"
  | "MULTI_WINDOW"
  | "BATTERY"
  | "MODULE";

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
  server_time: string;
}

export interface ApiFail {
  ok: false;
  error: ApiErrorBody;
  server_time: string;
}

export type ApiResponse<T> = ApiOk<T> | ApiFail;

export interface SessionPayload {
  uid: number;
  sid: string;
  role: Role;
  exp: number;
}

export interface JurusanRow {
  id: number;
  kode: string;
  nama: string;
  created_at: string;
  jumlah_kelas: number;
}

export interface KelasRow {
  id: number;
  jurusan_id: number;
  tingkat: number;
  nama: string;
  created_at: string;
  jurusan_kode: string;
  jurusan_nama: string;
  jumlah_siswa: number;
}

export interface SiswaRow {
  id: number;
  username: string;
  nama_display: string;
  kelas_id: number;
  status: SiswaStatus;
  last_device_fp: string | null;
  created_at: string;
  kelas_nama: string;
  jurusan_kode: string;
  jurusan_nama: string;
}

export interface SiswaProfile {
  id: number;
  username: string;
  nama_display: string;
  kelas_id: number;
  kelas_nama: string;
  jurusan_kode: string;
  jurusan_nama: string;
  status: SiswaStatus;
}

export interface AdminProfile {
  id: number;
  username: string;
  nama_display: string;
  role: AdminRole;
  status: AdminStatus;
  /** Classes a guru is assigned to. Empty for the owner (all classes). */
  kelas_ids: number[];
  kelas_nama: string[];
}

export interface AdminAccountRow {
  id: number;
  username: string;
  nama_display: string;
  role: AdminRole;
  status: AdminStatus;
  kelas_ids: number[];
  kelas_nama: string[];
  created_at: string;
}

export interface UjianSiswa {
  id: number;
  judul: string;
  mapel: string;
  window_start: string;
  window_end: string;
  status: UjianStatus;
  /** Derived from the schedule so the badge never disagrees with the server. */
  fase: ExamPhase;
  /** True when the server already generated this student's token. */
  token_siap: boolean;
  bisa_claim: boolean;
  sudah_selesai: boolean;
}

export interface UjianAdmin {
  id: number;
  judul: string;
  mapel: string;
  kelas_ids: number[];
  kelas_nama: string[];
  window_start: string;
  window_end: string;
  status: UjianStatus;
  fase: ExamPhase;
  created_by: number;
  created_at: string;
  token_count: number;
  token_terpakai: number;
  sesi_count: number;
  sesi_aktif_count: number;
  /** Set only by the activation response: tokens still missing after the batch. */
  token_tersisa?: number;
}

export interface SesiAktifInfo {
  sesi_id: string;
  ujian_id: number;
  ujian_judul: string;
  mapel: string;
  status: SesiStatus;
  started_at: string;
  ends_at: string;
  last_beat_at: string | null;
  /** Active exit limit, so locked-screen copy matches the school's setting. */
  max_exit_forced: number;
}

export interface LoginSiswaData {
  session_token: string;
  siswa: SiswaProfile;
  ujian: UjianSiswa[];
  sesi_aktif: SesiAktifInfo | null;
}

export interface LoginAdminData {
  session_token: string;
  admin: AdminProfile;
}

/**
 * Raw device signals reported by APK v11+ to `/app/preflight` (optional field).
 *
 * Every value is tri-state: `true`/`false` when the check ran, `null` when the
 * OS refused to answer, and absent when the client did not collect it. The
 * server scoring must never treat a missing/failed check as "clean".
 */
export interface DeviceSignals {
  v: 1;
  /** Epoch millis when the snapshot was taken. */
  collected_at?: number;
  build?: {
    fingerprint?: string;
    model?: string;
    manufacturer?: string;
    brand?: string;
    device?: string;
    product?: string;
    hardware?: string;
    board?: string;
    host?: string;
    tags?: string;
    type?: string;
    id?: string;
    android_release?: string;
    sdk_int?: number;
  };
  /** `Build.FINGERPRINT` parts match `Build.*` (format check, not a block alone). */
  fingerprint_coherent?: boolean | null;
  /** `ro.product.first_api_level`; 0/missing = unknown, never an anomaly. */
  first_api_level?: number | null;
  first_api_level_anomaly?: boolean | null;
  abis?: string[];
  /** True when the ARM-only APK sees no ARM ABI at all (x86-only device). */
  x86_abi?: boolean | null;
  mixed_abi?: boolean | null;
  native_bridge?: {
    isa_arm?: string | null;
    isa_arm64?: string | null;
    bridge?: string | null;
    enabled?: boolean | null;
  };
  /** Build-field keywords that only emulators use. */
  build_hits?: string[];
  qemu_files?: string[];
  genymotion_files?: string[];
  /** Legacy native `isEmulator()` result (string heuristics). */
  emulator_build?: boolean | null;
  phone_type?: number | null;
  sim_state?: number | null;
  network_operator?: string;
  has_telephony?: boolean | null;
  sensor_count?: number | null;
  has_accelerometer?: boolean | null;
  has_gyroscope?: boolean | null;
  /** How many feature-vs-sensor pairs disagree (feature from XML, sensor from HAL). */
  feature_sensor_desync?: number | null;
  gl?: {
    vendor?: string | null;
    renderer?: string | null;
    version?: string | null;
  } | null;
  /** Installed packages that only exist on virtual-Android / cloner / root setups. */
  vm_packages?: string[];
  cloner_packages?: string[];
  root_packages?: string[];
  hook_packages?: string[];
  source_dir?: string | null;
  files_dir?: string | null;
  data_dir?: string | null;
  uid?: number | null;
  /** `Process.myUid() / 100000`; 0 is the main user, >0 is a work profile/clone. */
  user_id?: number | null;
  source_dir_suspicious?: boolean | null;
  files_dir_suspicious?: boolean | null;
  su_paths?: string[];
  test_keys?: boolean | null;
  /** Legacy native `isRooted()` result. */
  rooted?: boolean | null;
  xposed_class?: boolean | null;
  hook_map_hits?: string[];
  dev_options?: boolean | null;
  adb_enabled?: boolean | null;
  /** Enabled accessibility service ids (auto-clicker detection, flag only). */
  accessibility_services?: string[];
  battery?: {
    level: number;
    status: number;
    charging: boolean;
  } | null;
  kernel_version?: string | null;
  /**
   * APK v13+: device properties from the native property store (`getprop`) plus
   * `os.version`. A container that hooks only the Java `Build` class leaves these
   * values unmasked, so the server can compare them with `build`. Raw values only;
   * all weights/decisions stay on the server.
   */
  platform?: {
    model?: string;
    manufacturer?: string;
    brand?: string;
    device?: string;
    product?: string;
    fingerprint?: string;
    sdk_int?: number;
    release?: string;
    board?: string;
    board_platform?: string;
    hardware?: string;
    boot_hardware?: string;
    bootloader?: string;
    build_host?: string;
    build_user?: string;
    security_patch?: string;
    system_fingerprint?: string;
    vendor_fingerprint?: string;
    odm_fingerprint?: string;
  } | null;
  /** System property keys that only virtual-Android containers/root hiders set. */
  vm_prop_hits?: string[];
  /** `System.getProperty("os.version")`; in a VM this is often the host kernel. */
  os_version?: string | null;
}

/** Accelerometer sampling result; emulators/VM often report a constant vector. */
export interface AccelStats {
  samples: number;
  distinct: number;
  variance_x: number;
  variance_y: number;
  variance_z: number;
}

export interface PreflightData {
  lolos: boolean;
  blokir: PreflightBlockReason[];
  peringatan: string[];
  pesan: string[];
}

/**
 * Answer of `POST /app/exam/token/check`: the token is valid for this student
 * and its exam is still open. The app checks this BEFORE the device inspection,
 * so a typo cannot trigger a full inspection.
 */
export interface TokenCheckData {
  ujian_id: number;
  ujian_judul: string;
  sudah_terpakai: boolean;
  /**
   * True when a `sesi_ujian` row already exists for this token. A consumed
   * token with a session is resumed from Beranda / unlocked with a backup token;
   * a consumed token without a session needs the teacher to reissue it (T4).
   */
  ada_sesi: boolean;
}

export interface ClaimUjianMeta {
  id: number;
  judul: string;
  mapel: string;
  window_start: string;
  window_end: string;
}

export interface ClaimData {
  sesi_id: string;
  token_id: number;
  ujian: ClaimUjianMeta;
  started_at: string;
  /** Always the exam window close: every student's deadline is the same. */
  ends_at: string;
  server_ecdh_pub: string;
  server_sig: string;
  ciphertext: string;
  iv: string;
  tag: string;
  iat: string;
  heartbeat_sec: number;
  offline_tolerance_sec: number;
  /** Kept for APK <= v16 compatibility; no automatic finish is performed. */
  grace_submit_sec: number;
  max_exit_forced: number;
}

export interface HeartbeatData {
  sesi_id: string;
  status: SesiStatus;
  ends_at: string;
  extra_time_sec: number;
  exit_forced_count: number;
  /** Legacy APK <= v16 summary flag; never used to decide a session status. */
  submitted_detected: boolean;
  /** Server time the session actually finished; null while it is running. */
  finished_at: string | null;
  /**
   * Number of client events the server refused to store because the session
   * exceeded the abuse cap (K4). The client keeps them queued; omitted when 0.
   */
  dropped_events?: number;
}

export interface FinishData {
  sesi_id: string;
  status: SesiStatus;
  finished_at: string;
  finish_mode: FinishMode;
  /** Legacy APK <= v16 summary flag; new clients do not send it. */
  submitted_detected: boolean;
}

export interface UnlockData {
  sesi_id: string;
  status: SesiStatus;
  ends_at: string;
  exit_forced_count: number;
}

/** Signed one-time challenge for hardware key attestation. */
export interface AttestationChallengeData {
  nonce: string;
  expires_at: string;
}

export interface RiwayatItem {
  sesi_id: string;
  ujian_id: number;
  ujian_judul: string;
  mapel: string;
  started_at: string;
  ends_at: string;
  finished_at: string | null;
  status: SesiStatus;
  finish_mode: FinishMode | null;
  exit_forced_count: number;
}

export interface ProfileData {
  siswa: SiswaProfile;
  ujian: UjianSiswa[];
  riwayat: RiwayatItem[];
  sesi_aktif: SesiAktifInfo | null;
}

export interface TokenRow {
  id: number;
  ujian_id: number;
  siswa_id: number;
  token: string;
  status: "BELUM" | "TERPAKAI";
  /**
   * True when the token was consumed but no session was ever created for it —
   * the student was refused during claim (wrong class, other device, hardware
   * check). Such a student has no session, so the normal "backup token" flow
   * does not apply and the teacher needs "Terbitkan token baru" instead.
   */
  tanpa_sesi: boolean;
  used_at: string | null;
  created_at: string;
  nama_display: string;
  username: string;
  kelas_nama: string;
  jurusan_kode: string;
}

export interface GenerateTokenData {
  ujian_id: number;
  dibuat: number;
  /** Tokens still missing after this batch; the SPA calls again while it is > 0. */
  sisa: number;
}

/** Answer of `POST /admin/ujian/:id/tokens/reissue` (T4 rescue path). */
export interface ReissueTokenData {
  siswa_id: number;
  token: string;
}

export interface BackupTokenData {
  backup_token_id: number;
  sesi_id: string;
  token: string;
  created_at: string;
}

export interface ExtraTimeData {
  sesi_id: string;
  ends_at: string;
  extra_time_sec: number;
}

export interface EventRow {
  id: number;
  sesi_id: string | null;
  siswa_id: number | null;
  ujian_id: number | null;
  ts: string;
  type: EventType;
  detail: string | null;
  siswa_nama: string | null;
  kelas_nama: string | null;
  /** Exam title; NULL for events that happened before an exam was attached. */
  ujian_judul: string | null;
}

export interface MonitorSiswaRow {
  siswa_id: number;
  nama_display: string;
  username: string;
  kelas_nama: string;
  jurusan_kode: string;
  sesi_id: string | null;
  status: EffectiveSesiStatus;
  started_at: string | null;
  ends_at: string | null;
  remaining_sec: number | null;
  exit_forced_count: number;
  extra_time_sec: number;
  last_beat_at: string | null;
  finished_at: string | null;
  finish_mode: FinishMode | null;
  submitted_detected: boolean;
  /**
   * How many backup tokens were already used by this student's session. The
   * monitor no longer repeats the main token's BELUM/TERPAKAI status because the
   * token card page already shows it (owner decision 7 Dec 2026).
   */
  backup_token_terpakai: number;
  flags: EventType[];
  /**
   * Latest device-check detail (score + machine flags) for this student, so the
   * teacher can see WHY the device was flagged. Null when no scored event is
   * attached to the session. The raw signal snapshot is never sent to the client.
   */
  device_risk: DeviceRiskDetail | null;
  /**
   * Server-side suspicion markers ("perlu dicek"), NOT a block.
   * The device self-reports its preflight result, so the server can only flag
   * inconsistencies for the teacher to look at (DECISIONS 2026-11-30).
   */
  suspect: SuspectReason[];
}

/** Compact device-check result attached to a session for the teacher monitor. */
export interface DeviceRiskDetail {
  skor: number;
  flags: string[];
}

/**
 * Plain-Indonesian labels for the device-risk machine flags. Display-only: the
 * flag keys are part of the server scoring contract and must never be renamed.
 */
export const DEVICE_FLAG_LABELS: Record<string, string> = {
  x86_abi: "ABI perangkat x86, bukan ARM",
  native_bridge: "Penerjemah ARM di perangkat x86",
  mixed_abi: "ABI campuran x86 dan ARM",
  build_hits: "Nama perangkat cocok dengan emulator",
  fingerprint_incoherent: "Sidik jari perangkat tidak konsisten",
  first_api_anomaly: "Level API awal tidak masuk akal",
  emulator_build: "Ciri nama emulator terdeteksi",
  accel_constant: "Sensor gerak mengirim nilai konstan",
  feature_sensor_desync: "Daftar fitur dan sensor tidak cocok",
  gl_software: "GPU perangkat lunak/emulator",
  missing_accel: "Sensor gerak tidak tersedia",
  qemu_files: "Berkas khas emulator ditemukan",
  genymotion_files: "Berkas khas Genymotion ditemukan",
  no_telephony: "Perangkat tidak punya fitur telepon",
  no_sim: "Tidak ada kartu SIM",
  cloner_package: "Aplikasi kloning/ruang ganda terpasang",
  source_dir_suspicious: "Lokasi APK tidak wajar (di dalam aplikasi lain)",
  files_dir_suspicious: "Folder data tidak wajar (di dalam aplikasi lain)",
  user_id_not_zero: "Akun perangkat bukan pengguna utama (profil kerja/kloning)",
  vm_package: "Aplikasi virtual Android terpasang",
  root_package: "Aplikasi root terpasang",
  kernel_mismatch: "Versi kernel tidak cocok dengan versi Android",
  su_binary: "Biner root (su) ditemukan",
  rooted: "Akses root terdeteksi",
  test_keys: "Firmware uji (test-keys)",
  xposed_class: "Framework hook (Xposed) aktif",
  hook_maps: "Library hook/instrumentasi ditemukan",
  dev_options: "Opsi pengembang aktif",
  adb_enabled: "USB debugging aktif",
  accessibility_unknown: "Aplikasi aksesibilitas tidak dikenal aktif",
  platform_prop_mismatch: "Properti sistem tidak cocok dengan data Build (indikasi penyamaran perangkat)",
  vm_prop_hit: "Ditemukan properti sistem khas aplikasi virtual/container",
  kernel_vintage_mismatch: "Kernel terlalu baru untuk versi Android yang dilaporkan",
  vendor_fingerprint_mismatch: "Sidik jari sistem/vendor tidak cocok dengan perangkat yang diklaim",
};

/** Human-readable label for a device-risk flag; unknown flags show verbatim. */
export function deviceFlagLabel(flag: string): string {
  return DEVICE_FLAG_LABELS[flag] ?? flag;
}

export type SuspectReason =
  | "SELF_REPORT_CLEAN_BUT_ANOMALY"
  | "DEVICE_CHANGED"
  | "REPEATED_CLAIM_FAILURE"
  | "UNUSUAL_CLOCK_JUMP";

/** Human-readable labels for the teacher monitor (Indonesian, PLAN 14.1 #2). */
export const SUSPECT_LABELS: Record<SuspectReason, string> = {
  SELF_REPORT_CLEAN_BUT_ANOMALY: "Laporan perangkat bersih tapi ada kejanggalan",
  DEVICE_CHANGED: "Perangkat berganti",
  REPEATED_CLAIM_FAILURE: "Ada percobaan memasukkan token yang gagal",
  UNUSUAL_CLOCK_JUMP: "Jam perangkat melompat tidak wajar",
};

export interface MonitorRingkasan {
  total: number;
  belum_mulai: number;
  berjalan: number;
  terputus: number;
  terkunci: number;
  selesai: number;
  waktu_habis: number;
  /** Cancelled sessions are neither "finished" nor "time up". */
  dibatalkan: number;
}

/**
 * Limits the monitor needs to render counters honestly. Sent with the aggregated
 * monitor payload so the SPA does not need a second request per poll.
 */
export interface MonitorBatas {
  max_exit_forced: number;
  max_backup_token_per_sesi: number;
}

export interface MonitorData {
  ujian: UjianAdmin;
  ringkasan: MonitorRingkasan;
  siswa: MonitorSiswaRow[];
  events: EventRow[];
  /** Active limits from `settings`, so the SPA never hardcodes them. */
  batas: MonitorBatas;
  /**
   * Opaque cursor for the next poll. Omitted on the first request (no `since`).
   * Pass it back as `cursor` so no event is skipped when several events share
   * the same timestamp.
   */
  next_cursor?: string | null;
}

export interface DashboardData {
  ujian_hari_ini: number;
  ujian_aktif: number;
  siswa_total: number;
  sesi_aktif: number;
  anomali_24jam: number;
  ujian: UjianAdmin[];
}

export interface ImportRowResult {
  baris: number;
  username: string;
  ok: boolean;
  pesan: string;
}

export interface ImportData {
  total: number;
  berhasil: number;
  gagal: number;
  hasil: ImportRowResult[];
}

export interface SettingsData {
  settings: AppSettings;
}

export interface HealthData {
  name: string;
  version: string;
}
