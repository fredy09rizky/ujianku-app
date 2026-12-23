import { z } from "zod";
import {
  BACKUP_TOKEN_LENGTH,
  DEVICE_CHECK_MODES,
  EVENT_BATCH_MAX,
  EXTRA_TIME_MAX_MINUTES,
  EXTRA_TIME_MIN_MINUTES,
  HEARTBEAT_MAX_SEC,
  HEARTBEAT_MIN_SEC,
  MAX_BACKUP_TOKEN_MAX,
  MAX_BACKUP_TOKEN_MIN,
  MAX_EXIT_FORCED_MAX,
  MAX_EXIT_FORCED_MIN,
  OFFLINE_TOLERANCE_MAX_SEC,
  OFFLINE_TOLERANCE_MIN_SEC,
  TOKEN_ALPHABET,
  TOKEN_LENGTH,
} from "./constants";
import { CLIENT_EVENT_TYPES, EVENT_TYPES } from "./events";
import { adminPasswordProblem } from "./password-policy";

const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username minimal 3 karakter.")
  .max(32, "Username maksimal 32 karakter.")
  .regex(/^[A-Za-z0-9._-]+$/, "Username hanya boleh huruf, angka, titik, garis bawah, dan strip.");

const passwordSchema = z
  .string()
  .min(6, "Password minimal 6 karakter.")
  .max(128, "Password maksimal 128 karakter.");

/** Owner/teacher accounts: longer and not a common password. */
export const adminPasswordSchema = z
  .string()
  .superRefine((value, ctx) => {
    const problem = adminPasswordProblem(value);
    if (problem) {
      ctx.addIssue({ code: "custom", message: problem });
    }
  });

const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Nama wajib diisi.")
  .max(80, "Nama maksimal 80 karakter.");

const deviceFpSchema = z
  .string({ error: "Fingerprint perangkat tidak valid." })
  .trim()
  .regex(/^[a-fA-F0-9]{16,128}$/, "Fingerprint perangkat tidak valid.");

// SQLite/D1 stores UTC ISO strings and compares them as text, so every accepted
// datetime (including +07:00 input) must be normalized before it reaches a query.
const isoDateTimeSchema = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Tanggal tidak valid.",
  })
  .transform((value) => new Date(value).toISOString());

const linkFormSchema = z
  .string()
  .trim()
  .max(2000, "Link form maksimal 2000 karakter.")
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        // Owner decision 18 Dec 2026: any HTTPS host is allowed (school forms
        // may live on a custom domain), but cleartext and embedded credentials
        // are never accepted.
        return url.protocol === "https:" && url.username === "" && url.password === "";
      } catch {
        return false;
      }
    },
    { message: "Link form harus URL https:// yang valid tanpa user@host." },
  );

const kelasIdsSchema = z
  .array(z.number().int().positive())
  .min(1, "Pilih minimal satu kelas.")
  .max(50, "Terlalu banyak kelas dipilih.");

/**
 * Current Android window mode. Optional so an older APK that does not report it
 * keeps working (the server then treats a MULTI_WINDOW event as a strike).
 */
const windowStateSchema = z.enum(["SAFE", "SPLIT", "FLOATING"]);

/**
 * Device-integrity payload from APK v11+ (optional; older clients omit it).
 *
 * The schema is bounded on purpose: the body is client-controlled, so every
 * string/list is capped. Unknown keys are allowed (`.looseObject`) so a future
 * APK can add a signal without the old server rejecting the whole check.
 */
const signalString = z.string().trim().max(160);
const signalStringList = z.array(signalString).max(32);

export const accelStatsSchema = z.object({
  samples: z.number().int().min(0).max(100_000),
  distinct: z.number().int().min(0).max(100_000),
  variance_x: z.number().min(0).max(1_000_000),
  variance_y: z.number().min(0).max(1_000_000),
  variance_z: z.number().min(0).max(1_000_000),
});

export const deviceSignalsSchema = z.looseObject({
  v: z.literal(1),
  collected_at: z.number().int().positive().optional(),
  build: z
    .looseObject({
      fingerprint: signalString.optional(),
      model: signalString.optional(),
      manufacturer: signalString.optional(),
      brand: signalString.optional(),
      device: signalString.optional(),
      product: signalString.optional(),
      hardware: signalString.optional(),
      board: signalString.optional(),
      host: signalString.optional(),
      tags: signalString.optional(),
      type: signalString.optional(),
      id: signalString.optional(),
      android_release: signalString.optional(),
      sdk_int: z.number().int().min(1).max(100).optional(),
    })
    .optional(),
  fingerprint_coherent: z.boolean().nullable().optional(),
  first_api_level: z.number().int().min(0).max(100).nullable().optional(),
  first_api_level_anomaly: z.boolean().nullable().optional(),
  abis: signalStringList.optional(),
  x86_abi: z.boolean().nullable().optional(),
  mixed_abi: z.boolean().nullable().optional(),
  native_bridge: z
    .looseObject({
      isa_arm: signalString.nullable().optional(),
      isa_arm64: signalString.nullable().optional(),
      bridge: signalString.nullable().optional(),
      enabled: z.boolean().nullable().optional(),
    })
    .optional(),
  build_hits: signalStringList.optional(),
  qemu_files: signalStringList.optional(),
  genymotion_files: signalStringList.optional(),
  emulator_build: z.boolean().nullable().optional(),
  phone_type: z.number().int().min(-1).max(10).nullable().optional(),
  sim_state: z.number().int().min(-1).max(10).nullable().optional(),
  network_operator: signalString.optional(),
  has_telephony: z.boolean().nullable().optional(),
  sensor_count: z.number().int().min(0).max(500).nullable().optional(),
  has_accelerometer: z.boolean().nullable().optional(),
  has_gyroscope: z.boolean().nullable().optional(),
  feature_sensor_desync: z.number().int().min(0).max(20).nullable().optional(),
  gl: z
    .looseObject({
      vendor: signalString.nullable().optional(),
      renderer: signalString.nullable().optional(),
      version: signalString.nullable().optional(),
    })
    .nullable()
    .optional(),
  vm_packages: signalStringList.optional(),
  cloner_packages: signalStringList.optional(),
  root_packages: signalStringList.optional(),
  hook_packages: signalStringList.optional(),
  source_dir: signalString.nullable().optional(),
  files_dir: signalString.nullable().optional(),
  data_dir: signalString.nullable().optional(),
  uid: z.number().int().min(0).max(2_000_000_000).nullable().optional(),
  user_id: z.number().int().min(0).max(1000).nullable().optional(),
  source_dir_suspicious: z.boolean().nullable().optional(),
  files_dir_suspicious: z.boolean().nullable().optional(),
  su_paths: signalStringList.optional(),
  test_keys: z.boolean().nullable().optional(),
  rooted: z.boolean().nullable().optional(),
  xposed_class: z.boolean().nullable().optional(),
  hook_map_hits: signalStringList.optional(),
  dev_options: z.boolean().nullable().optional(),
  adb_enabled: z.boolean().nullable().optional(),
  accessibility_services: signalStringList.optional(),
  battery: z
    .looseObject({
      level: z.number().int().min(-1).max(100),
      status: z.number().int().min(-1).max(10),
      charging: z.boolean(),
    })
    .nullable()
    .optional(),
  kernel_version: signalString.nullable().optional(),
  /**
   * APK v13+: device properties read from the system property store (`getprop`),
   * plus `os.version`. A container that hooks `android.os.Build` (Java) but not
   * the native property store exposes a mismatch here; the server owns all
   * weights/decisions (the APK only reports raw values).
   */
  platform: z
    .looseObject({
      model: signalString.optional(),
      manufacturer: signalString.optional(),
      brand: signalString.optional(),
      device: signalString.optional(),
      product: signalString.optional(),
      fingerprint: signalString.optional(),
      sdk_int: z.number().int().min(1).max(100).optional(),
      release: signalString.optional(),
      board: signalString.optional(),
      board_platform: signalString.optional(),
      hardware: signalString.optional(),
      boot_hardware: signalString.optional(),
      bootloader: signalString.optional(),
      build_host: signalString.optional(),
      build_user: signalString.optional(),
      security_patch: signalString.optional(),
      system_fingerprint: signalString.optional(),
      vendor_fingerprint: signalString.optional(),
      odm_fingerprint: signalString.optional(),
    })
    .nullable()
    .optional(),
  /** Property keys that only virtual-Android containers/root-hiding tools set. */
  vm_prop_hits: signalStringList.optional(),
  /** `System.getProperty("os.version")`; in a VM this is often the host kernel. */
  os_version: signalString.nullable().optional(),
});

const tokenAlphabetPattern = new RegExp(`^[${TOKEN_ALPHABET}]{${TOKEN_LENGTH}}$`);
const backupTokenPattern = new RegExp(`^[${TOKEN_ALPHABET}]{${BACKUP_TOKEN_LENGTH}}$`);

export const tokenSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(tokenAlphabetPattern, "Token ujian tidak valid."));

export const backupTokenSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(backupTokenPattern, "Token cadangan tidak valid."));

const base64UrlSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{32,200}$/, "Kunci publik tidak valid.");

export const loginSiswaSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, "Password wajib diisi.").max(128),
  device_fp: deviceFpSchema,
});

export const preflightSchema = z.object({
  user_ca: z.boolean(),
  /**
   * The CA check could not run at all (audit #76). Optional so an older APK that
   * does not send it keeps working.
   */
  ca_check_failed: z.boolean().optional(),
  multi_window: z.boolean(),
  signature_valid: z.boolean(),
  battery: z.number().min(0).max(100),
  clock_offset: z.number(),
  device_fp: deviceFpSchema,
  window_state: windowStateSchema.optional(),
  /**
   * APK v11+ raw device signals. Required by the server policy since 9 Dec 2026:
   * the field is optional here only so the worker can answer an outdated APK with
   * a clear 409 (`PEMERIKSAAN_PERANGKAT_DIPERLUKAN`) instead of a generic
   * validation error. A request without it is always refused.
   */
  signals: deviceSignalsSchema.optional(),
  /** Accelerometer sample; null when the sensor is missing/registration failed. */
  accel: accelStatsSchema.optional(),
  /**
   * The token the student is about to claim. Optional so the teacher/monitor
   * audit trail can be attached to the right exam even when the claim is refused
   * later (e.g. a suspicious device check). The server only uses it to resolve
   * an `ujian_id`; it never trusts it for a security decision.
   */
  token: tokenSchema.optional(),
});

/** Token-only lookup used before the device check, so a fake token costs nothing. */
export const tokenLookupSchema = z.object({
  token: tokenSchema,
  device_fp: deviceFpSchema,
});

export const claimSchema = z.object({
  token: tokenSchema,
  client_ecdh_pub: base64UrlSchema,
  device_fp: deviceFpSchema,
  window_state: windowStateSchema.optional(),
  // Optional at schema level so the handler can emit a specific integrity
  // error (and audit event) instead of a generic validation message.
  attestation_chain: z.array(z.string().trim().min(20).max(8192)).min(1).max(8).optional(),
  attestation_signature: z.string().trim().min(20).max(512).optional(),
  attestation_nonce: z.string().trim().min(20).max(1024).optional(),
});

export const resumeSchema = z.object({
  sesi_id: z.string().trim().min(8).max(64),
  client_ecdh_pub: base64UrlSchema,
  device_fp: deviceFpSchema,
  attestation_chain: z.array(z.string().trim().min(20).max(8192)).min(1).max(8).optional(),
  attestation_signature: z.string().trim().min(20).max(512).optional(),
  attestation_nonce: z.string().trim().min(20).max(1024).optional(),
});

export const integrityChallengeSchema = z.object({
  purpose: z.enum(["CLAIM", "RESUME"]),
});

export const clientEventSchema = z.object({
  /**
   * Client-generated idempotency key (UUID). A retried offline flush must not
   * insert the same event twice or count an exit strike twice.
   */
  id: z.string().trim().min(8).max(64).optional(),
  type: z.enum(CLIENT_EVENT_TYPES),
  ts: isoDateTimeSchema.optional(),
  detail: z.record(z.string(), z.unknown()).optional(),
});

export const heartbeatSchema = z.object({
  sesi_id: z.string().trim().min(8).max(64),
  events: z.array(clientEventSchema).max(EVENT_BATCH_MAX).optional(),
  client_time: isoDateTimeSchema,
  submitted_detected: z.boolean().optional(),
  window_state: windowStateSchema.optional(),
});

export const flushEventSchema = z.object({
  sesi_id: z.string().trim().min(8).max(64),
  events: z.array(clientEventSchema).min(1).max(EVENT_BATCH_MAX),
  submitted_detected: z.boolean().optional(),
});

export const finishSchema = z.object({
  sesi_id: z.string().trim().min(8).max(64),
  // AUTO is kept in the enum only so legacy APK v16 gets an explicit rejection
  // instead of a generic schema error. Only MANUAL can finish a session.
  mode: z.enum(["MANUAL", "AUTO"]),
  submitted_detected: z.boolean().optional(),
  window_state: windowStateSchema.optional(),
});

export const unlockSchema = z.object({
  sesi_id: z.string().trim().min(8).max(64).optional(),
  backup_token: backupTokenSchema,
  device_fp: deviceFpSchema,
});

export const adminLoginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, "Password wajib diisi.").max(128),
});

export const jurusanCreateSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(2, "Kode jurusan minimal 2 karakter.")
    .max(12, "Kode jurusan maksimal 12 karakter.")
    .regex(/^[A-Za-z0-9]+$/, "Kode jurusan hanya huruf dan angka.")
    .transform((value) => value.toUpperCase()),
  nama: displayNameSchema,
});

export const kelasCreateSchema = z.object({
  jurusan_id: z.number().int().positive(),
  tingkat: z.union([z.literal(10), z.literal(11), z.literal(12)]),
  nama: displayNameSchema,
});

export const kelasUpdateSchema = kelasCreateSchema.partial();

export const siswaCreateSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  nama_display: displayNameSchema,
  kelas_id: z.number().int().positive(),
  status: z.enum(["AKTIF", "NONAKTIF"]).optional(),
});

export const siswaUpdateSchema = z.object({
  password: passwordSchema.optional(),
  nama_display: displayNameSchema.optional(),
  kelas_id: z.number().int().positive().optional(),
  status: z.enum(["AKTIF", "NONAKTIF"]).optional(),
});

export const importCsvSchema = z.object({
  // The server imports one row per request, so a 2 MB body was pure attack
  // surface. 64 KB still fits a header plus one very long name/password row.
  csv: z.string().min(1, "Isi CSV wajib ada.").max(64_000, "CSV terlalu besar untuk satu baris impor."),
  /** Owner must opt in before an unknown major/class is created from a CSV row. */
  buat_kelas_baru: z.boolean().optional(),
});

/**
 * The exam duration is no longer an input: the student's deadline is the exam
 * window close, so open/close is the only schedule that matters.
 */
export const ujianCreateSchema = z
  .object({
    judul: z.string().trim().min(3, "Judul ujian minimal 3 karakter.").max(160),
    mapel: z.string().trim().min(2, "Mata pelajaran minimal 2 karakter.").max(80),
    kelas_ids: kelasIdsSchema,
    link_form: linkFormSchema,
    window_start: isoDateTimeSchema,
    window_end: isoDateTimeSchema,
  })
  .refine((value) => Date.parse(value.window_end) > Date.parse(value.window_start), {
    message: "Jadwal tutup harus setelah jadwal buka.",
    path: ["window_end"],
  });

export const ujianUpdateSchema = z
  .object({
    judul: z.string().trim().min(3).max(160).optional(),
    mapel: z.string().trim().min(2).max(80).optional(),
    kelas_ids: kelasIdsSchema.optional(),
    link_form: linkFormSchema.optional(),
    window_start: isoDateTimeSchema.optional(),
    window_end: isoDateTimeSchema.optional(),
    status: z.enum(["DRAF", "AKTIF", "SELESAI", "DIBATALKAN"]).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Tidak ada data yang diubah." })
  .refine(
    (value) =>
      value.window_start === undefined ||
      value.window_end === undefined ||
      Date.parse(value.window_end) > Date.parse(value.window_start),
    { message: "Jadwal tutup harus setelah jadwal buka.", path: ["window_end"] },
  );

export const generateTokensSchema = z.object({
  count: z.number().int().positive().max(1000).optional(),
});

/** T4 rescue path: re-issue the exam token of one student (consumed, no session). */
export const reissueTokenSchema = z.object({
  siswa_id: z.number().int().positive(),
});

export const backupTokenRequestSchema = z.object({
  sesi_id: z.string().trim().min(8).max(64),
});

export const extraTimeSchema = z.object({
  sesi_id: z.string().trim().min(8).max(64),
  menit: z
    .number()
    .int()
    .min(EXTRA_TIME_MIN_MINUTES, "Tambahan minimal 1 menit.")
    .max(EXTRA_TIME_MAX_MINUTES, "Tambahan maksimal 3 menit."),
});

export const settingsUpdateSchema = z
  .object({
    heartbeat_sec: z.number().int().min(HEARTBEAT_MIN_SEC).max(HEARTBEAT_MAX_SEC).optional(),
    offline_tolerance_sec: z
      .number()
      .int()
      .min(OFFLINE_TOLERANCE_MIN_SEC)
      .max(OFFLINE_TOLERANCE_MAX_SEC)
      .optional(),
    max_exit_forced: z
      .number()
      .int()
      .min(MAX_EXIT_FORCED_MIN)
      .max(MAX_EXIT_FORCED_MAX)
      .optional(),
    device_check_mode: z.enum(DEVICE_CHECK_MODES).optional(),
    min_battery_to_start: z.number().int().min(0).max(100).optional(),
    max_backup_token_per_sesi: z
      .number()
      .int()
      .min(MAX_BACKUP_TOKEN_MIN)
      .max(MAX_BACKUP_TOKEN_MAX)
      .optional(),
  })
  .strict();

/** Owner-only creation of a guru account. The role is never client-chosen. */
export const adminCreateSchema = z.object({
  username: usernameSchema,
  password: adminPasswordSchema,
  nama_display: displayNameSchema,
  kelas_ids: z.array(z.number().int().positive()).max(50).optional(),
});

export const adminUpdateSchema = z
  .object({
    nama_display: displayNameSchema.optional(),
    password: adminPasswordSchema.optional(),
    status: z.enum(["AKTIF", "NONAKTIF"]).optional(),
    kelas_ids: z.array(z.number().int().positive()).max(50).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Tidak ada data yang diubah." });

/**
 * Changing your own password always requires the current password and always
 * ends the session afterwards (owner policy, 7 Dec 2026).
 */
export const adminSelfPasswordSchema = z.object({
  password_lama: z.string().min(1, "Password lama wajib diisi.").max(128),
  password_baru: adminPasswordSchema,
});

export const monitorQuerySchema = z.object({
  ujian_id: z.coerce.number().int().positive(),
  /**
   * Opaque cursor returned by the previous poll (`CursorData.next`).
   * Preferred over `since` because a cursor carries both the timestamp and the
   * row id, so events written in the same millisecond are never skipped.
   */
  cursor: z.string().trim().max(120).optional(),
  since: isoDateTimeSchema.optional(),
});

export const eventsQuerySchema = z.object({
  ujian_id: z.coerce.number().int().positive().optional(),
  siswa_id: z.coerce.number().int().positive().optional(),
  type: z.enum(EVENT_TYPES).optional(),
  since: isoDateTimeSchema.optional(),
  /** Inclusive bounds (UTC ISO) for the Aktivitas date filter. */
  from: isoDateTimeSchema.optional(),
  until: isoDateTimeSchema.optional(),
  /** Opaque keyset cursor `ts|id` for loading older rows (order=desc). */
  before: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  order: z.enum(["asc", "desc"]).optional(),
});

export const ujianIdQuerySchema = z.object({
  ujian_id: z.coerce.number().int().positive(),
});

/** B13 activity CSV; optional filters must match what the teacher sees. */
export const aktivitasExportQuerySchema = z.object({
  ujian_id: z.coerce.number().int().positive().optional(),
  siswa_id: z.coerce.number().int().positive().optional(),
  type: z.enum(EVENT_TYPES).optional(),
  from: isoDateTimeSchema.optional(),
  until: isoDateTimeSchema.optional(),
});

export type AdminCreateInput = z.infer<typeof adminCreateSchema>;
export type AdminUpdateInput = z.infer<typeof adminUpdateSchema>;
export type AdminSelfPasswordInput = z.infer<typeof adminSelfPasswordSchema>;
