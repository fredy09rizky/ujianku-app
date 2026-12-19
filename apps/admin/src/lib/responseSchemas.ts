import { z } from "zod";

/**
 * Runtime guards for admin API responses. The SPA used to trust `data as T`, so
 * a server contract drift produced a render crash instead of a clear message.
 * These schemas intentionally validate the fields the UI consumes and allow
 * unknown extra fields, so additive server changes remain compatible.
 */
const adminRole = z.enum(["OWNER", "ADMIN"]);
const adminStatus = z.enum(["AKTIF", "NONAKTIF"]);
const ujianStatus = z.enum(["DRAF", "AKTIF", "SELESAI", "DIBATALKAN"]);
const examPhase = z.enum([
  "DRAF",
  "BELUM_DIMULAI",
  "BERLANGSUNG",
  "BERAKHIR",
  "SELESAI",
  "DIBATALKAN",
]);
const siswaStatus = z.enum(["AKTIF", "NONAKTIF"]);

const kelasIdList = z.array(z.number().int());
const kelasNamaList = z.array(z.string());

export const adminProfileSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  nama_display: z.string(),
  role: adminRole,
  status: adminStatus,
  kelas_ids: kelasIdList,
  kelas_nama: kelasNamaList,
});

export const loginAdminDataSchema = z.object({
  session_token: z.string(),
  admin: adminProfileSchema,
});

export const ujianAdminSchema = z.object({
  id: z.number().int(),
  judul: z.string(),
  mapel: z.string(),
  kelas_ids: kelasIdList,
  kelas_nama: kelasNamaList,
  window_start: z.string(),
  window_end: z.string(),
  status: ujianStatus,
  fase: examPhase,
  created_by: z.number().int(),
  created_at: z.string(),
  token_count: z.number().int(),
  token_terpakai: z.number().int(),
  sesi_count: z.number().int(),
  sesi_aktif_count: z.number().int(),
  token_tersisa: z.number().int().optional(),
});

export const kelasRowSchema = z.object({
  id: z.number().int(),
  jurusan_id: z.number().int(),
  tingkat: z.number().int(),
  nama: z.string(),
  created_at: z.string(),
  jurusan_kode: z.string(),
  jurusan_nama: z.string(),
  jumlah_siswa: z.number().int(),
});

export const jurusanRowSchema = z.object({
  id: z.number().int(),
  kode: z.string(),
  nama: z.string(),
  created_at: z.string(),
  jumlah_kelas: z.number().int(),
});

export const siswaRowSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  nama_display: z.string(),
  kelas_id: z.number().int(),
  status: siswaStatus,
  last_device_fp: z.string().nullable(),
  created_at: z.string(),
  kelas_nama: z.string(),
  jurusan_kode: z.string(),
  jurusan_nama: z.string(),
});

export const eventRowSchema = z.object({
  id: z.number().int(),
  sesi_id: z.string().nullable(),
  siswa_id: z.number().int().nullable(),
  ujian_id: z.number().int().nullable(),
  ts: z.string(),
  type: z.string(),
  detail: z.string().nullable(),
  siswa_nama: z.string().nullable(),
  kelas_nama: z.string().nullable(),
  ujian_judul: z.string().nullable().optional(),
});

export const monitorSiswaRowSchema = z.object({
  siswa_id: z.number().int(),
  nama_display: z.string(),
  username: z.string(),
  kelas_nama: z.string(),
  jurusan_kode: z.string(),
  sesi_id: z.string().nullable(),
  status: z.string(),
  started_at: z.string().nullable(),
  ends_at: z.string().nullable(),
  remaining_sec: z.number().nullable(),
  // Defence in depth for older servers that still send NULL for a student without
  // a session: normalise instead of failing the whole monitor page.
  exit_forced_count: z.number().int().nullable().transform((value) => value ?? 0),
  extra_time_sec: z.number().int().nullable().transform((value) => value ?? 0),
  last_beat_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  finish_mode: z.string().nullable(),
  submitted_detected: z.boolean(),
  backup_token_terpakai: z.number().int().nullable().transform((value) => value ?? 0),
  flags: z.array(z.string()),
  device_risk: z
    .object({
      skor: z.number(),
      flags: z.array(z.string()),
    })
    .nullable(),
  suspect: z.array(z.string()),
});

export const monitorDataSchema = z.object({
  ujian: ujianAdminSchema,
  ringkasan: z.object({
    total: z.number().int(),
    belum_mulai: z.number().int(),
    berjalan: z.number().int(),
    terputus: z.number().int(),
    terkunci: z.number().int(),
    selesai: z.number().int(),
    waktu_habis: z.number().int(),
    dibatalkan: z.number().int(),
  }),
  siswa: z.array(monitorSiswaRowSchema),
  events: z.array(eventRowSchema),
  batas: z.object({
    max_exit_forced: z.number().int(),
    max_backup_token_per_sesi: z.number().int(),
  }),
  next_cursor: z.string().nullable().optional(),
});

export const dashboardDataSchema = z.object({
  ujian_hari_ini: z.number().int(),
  ujian_aktif: z.number().int(),
  siswa_total: z.number().int(),
  sesi_aktif: z.number().int(),
  anomali_24jam: z.number().int(),
  ujian: z.array(ujianAdminSchema),
});

export const settingsDataSchema = z.object({
  settings: z.object({
    heartbeat_sec: z.number(),
    offline_tolerance_sec: z.number(),
    grace_submit_sec: z.number(),
    max_exit_forced: z.number(),
    device_check_mode: z.enum(["LONGGAR", "SEIMBANG", "KETAT"]),
    min_battery_to_start: z.number(),
    max_backup_token_per_sesi: z.number(),
  }),
});

export const adminAccountRowSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  nama_display: z.string(),
  role: adminRole,
  status: adminStatus,
  kelas_ids: kelasIdList,
  kelas_nama: kelasNamaList,
  created_at: z.string(),
});

export const tokenRowSchema = z.object({
  id: z.number().int(),
  ujian_id: z.number().int(),
  siswa_id: z.number().int(),
  token: z.string(),
  status: z.enum(["BELUM", "TERPAKAI"]),
  used_at: z.string().nullable(),
  created_at: z.string(),
  nama_display: z.string(),
  username: z.string(),
  kelas_nama: z.string(),
  jurusan_kode: z.string(),
});

export const generateTokenDataSchema = z.object({
  ujian_id: z.number().int(),
  dibuat: z.number().int(),
  sisa: z.number().int(),
});

export const importDataSchema = z.object({
  total: z.number().int(),
  berhasil: z.number().int(),
  gagal: z.number().int(),
  hasil: z.array(
    z.object({
      baris: z.number().int(),
      username: z.string(),
      ok: z.boolean(),
      pesan: z.string(),
    }),
  ),
});

export const backupTokenDataSchema = z.object({
  backup_token_id: z.number().int(),
  sesi_id: z.string(),
  token: z.string(),
  created_at: z.string(),
});

export const extraTimeDataSchema = z.object({
  sesi_id: z.string(),
  ends_at: z.string(),
  extra_time_sec: z.number(),
});

const deleteResultSchema = z.object({ dihapus: z.boolean() });
const logoutResultSchema = z.object({ keluar: z.boolean() });

/** Returns a schema for a known admin endpoint, or null when unchecked. */
export function responseSchemaFor(
  method: string,
  pathname: string,
): z.ZodTypeAny | null {
  const path = pathname.split("?")[0] ?? pathname;
  if (path === "/admin/login") return loginAdminDataSchema;
  if (path === "/admin/me") return adminProfileSchema;
  if (path === "/admin/me/password") return logoutResultSchema;
  if (path === "/admin/dashboard") return dashboardDataSchema;
  if (path === "/admin/monitor") return monitorDataSchema;
  if (path === "/admin/events") return z.array(eventRowSchema);
  if (path === "/admin/logout") return logoutResultSchema;
  if (path === "/admin/ujian") {
    return method === "GET" ? z.array(ujianAdminSchema) : ujianAdminSchema;
  }
  if (/^\/admin\/ujian\/\d+$/.test(path)) {
    return method === "DELETE" ? deleteResultSchema : ujianAdminSchema;
  }
  if (/^\/admin\/ujian\/\d+\/tokens$/.test(path)) return z.array(tokenRowSchema);
  if (/^\/admin\/ujian\/\d+\/tokens\/generate$/.test(path)) return generateTokenDataSchema;
  if (path === "/admin/kelas" || /^\/admin\/kelas\/\d+$/.test(path)) {
    return method === "GET" ? z.array(kelasRowSchema) : method === "DELETE" ? deleteResultSchema : kelasRowSchema;
  }
  if (path === "/admin/jurusan" || /^\/admin\/jurusan\/\d+$/.test(path)) {
    return method === "GET" ? z.array(jurusanRowSchema) : method === "DELETE" ? deleteResultSchema : jurusanRowSchema;
  }
  if (path === "/admin/siswa") {
    return method === "GET" ? z.array(siswaRowSchema) : siswaRowSchema;
  }
  if (path === "/admin/siswa/import") return importDataSchema;
  if (/^\/admin\/siswa\/\d+$/.test(path)) {
    return method === "DELETE" ? deleteResultSchema : siswaRowSchema;
  }
  if (path === "/admin/settings") return settingsDataSchema;
  if (path === "/admin/admins") {
    return method === "GET" ? z.array(adminAccountRowSchema) : adminAccountRowSchema;
  }
  if (/^\/admin\/admins\/\d+$/.test(path)) {
    return method === "DELETE" ? deleteResultSchema : adminAccountRowSchema;
  }
  if (path === "/admin/backup-token") return backupTokenDataSchema;
  if (path === "/admin/extra-time") return extraTimeDataSchema;
  return null;
}
