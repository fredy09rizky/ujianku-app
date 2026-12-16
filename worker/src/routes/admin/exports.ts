import { Hono } from "hono";
import type { EventType } from "@ujianku/shared";
import {
  aktivitasExportQuerySchema,
  EVENT_LABELS,
  formatEventDetail,
  formatWibCsv,
  nowIso,
  ujianIdQuerySchema,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, bindMarks, first } from "../../lib/db";
import { WorkerError } from "../../lib/errors";
import {
  examScopeSql,
  getUjianAdmin,
  viewerExamKelasIds,
  viewerKelasIds,
} from "../../lib/exams";
import { buildCsv, csvHeaders, wibOrDash } from "../../lib/html";
import {
  buildMonitorRows,
  expireExamStudentSessions,
  flagsForExam,
  listExamStudents,
} from "../../lib/monitor";
import { offlineTotals, type OfflineEventRow } from "../../lib/offline";
import { effectiveDurationMinutes, modeLabel } from "../../lib/report";
import { loadSettings } from "../../lib/settings";
import { assertExamView } from "../../lib/session";
import { parseQuery } from "../../lib/validate";

export const exportRoutes = new Hono<AppEnv>();

/**
 * One CSV may not scan the whole 90-day audit log. Besides the free-tier CPU
 * risk, a multi-megabyte response is useless to a teacher. The message tells
 * them how to narrow the filter instead of silently truncating evidence.
 */
const AKTIVITAS_EXPORT_MAX_ROWS = 5000;

interface ActivityRow {
  ts: string;
  ujian_judul: string | null;
  nama_display: string | null;
  kelas_nama: string | null;
  username: string | null;
  type: EventType;
  detail: string | null;
}

exportRoutes.get("/export/aktivitas", async (c) => {
  const query = parseQuery(c, aktivitasExportQuerySchema);
  const conditions: string[] = [];
  const params: Array<string | number> = [];
  // Without an exam filter the export covers the same rows the Aktivitas page
  // shows: every exam in scope plus pre-exam login/preflight events.
  let exam: Awaited<ReturnType<typeof getUjianAdmin>> = null;
  if (query.ujian_id !== undefined) {
    exam = await getUjianAdmin(c.env.DB, query.ujian_id);
    if (!exam) {
      throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
    }
    assertExamView(c, exam);
    conditions.push("e.ujian_id = ?");
    params.push(exam.id);
  }
  // Guru only exports the activity of students in their assigned classes
  // (owner decision 8 Dec 2026). Exam-level events with no student stay visible.
  const scope = viewerKelasIds(c.get("admin"));
  if (scope !== null) {
    if (exam === null) {
      const examScope = examScopeSql({ adminId: c.get("admin").id });
      conditions.push(
        `(e.ujian_id IN (SELECT u.id FROM ujian u WHERE ${examScope.sql})
          OR (e.ujian_id IS NULL AND e.siswa_id IS NOT NULL))`,
      );
      params.push(...examScope.params);
    }
    if (scope.length === 0) {
      conditions.push("e.siswa_id IS NULL");
    } else {
      conditions.push(
        `(e.siswa_id IS NULL OR s.kelas_id IN (${bindMarks(scope.length)}))`,
      );
      params.push(...scope);
    }
  }
  if (query.siswa_id) {
    conditions.push("e.siswa_id = ?");
    params.push(query.siswa_id);
  }
  if (query.type) {
    conditions.push("e.type = ?");
    params.push(query.type);
  }
  if (query.from) {
    conditions.push("e.ts >= ?");
    params.push(query.from);
  }
  if (query.until) {
    conditions.push("e.ts <= ?");
    params.push(query.until);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const total = await first<{ n: number }>(
    c.env.DB,
    `SELECT COUNT(*) AS n FROM event_log e
     LEFT JOIN siswa s ON s.id = e.siswa_id
     ${where}`,
    ...params,
  );
  if ((total?.n ?? 0) > AKTIVITAS_EXPORT_MAX_ROWS) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      `Terlalu banyak baris (${total?.n ?? 0}). Pilih ujian, siswa, atau tipe kejadian dulu, lalu ekspor lagi.`,
      400,
    );
  }
  const rows = await allRows<ActivityRow>(
    c.env.DB,
    `SELECT e.ts, uj.judul AS ujian_judul, s.nama_display, k.nama AS kelas_nama,
            s.username, e.type, e.detail
     FROM event_log e
     LEFT JOIN siswa s ON s.id = e.siswa_id
     LEFT JOIN kelas k ON k.id = s.kelas_id
     LEFT JOIN ujian uj ON uj.id = e.ujian_id
     ${where}
     ORDER BY e.ts ASC`,
    ...params,
  );
  const csv = buildCsv(
    ["waktu_wib", "ujian", "nama", "kelas", "username", "tipe_event", "detail"],
    rows.map((row) => [
      formatWibCsv(row.ts),
      row.ujian_judul ?? "-",
      row.nama_display ?? "-",
      row.kelas_nama ?? "-",
      row.username ?? "-",
      row.type,
      formatEventDetail(row.type, row.detail),
    ]),
  );
  const suffix = [
    query.siswa_id ? `siswa-${query.siswa_id}` : "",
    query.type ? `tipe-${query.type}` : "",
    query.from ? `dari-${query.from.slice(0, 10)}` : "",
    query.until ? `sampai-${query.until.slice(0, 10)}` : "",
  ].filter(Boolean);
  const scopeName = exam ? `ujian-${exam.id}` : "semua";
  const filename = `aktivitas-${scopeName}${suffix.length ? `-${suffix.join("-")}` : ""}.csv`;
  return c.body(csv, 200, csvHeaders(filename));
});

/**
 * Human-readable finish mode and effective duration live in lib/report so the
 * CSVs and the printed berita acara cannot drift apart.
 */
exportRoutes.get("/export/rekap", async (c) => {
  const query = parseQuery(c, ujianIdQuerySchema);
  const exam = await getUjianAdmin(c.env.DB, query.ujian_id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamView(c, exam);
  const now = nowIso();
  const settings = await loadSettings(c.env.DB);
  const admin = c.get("admin");
  const scope = viewerKelasIds(admin);
  // A guru's recap only contains the students of their assigned classes, also on
  // a multi-class exam (owner decision 8 Dec 2026).
  const visibleKelas = viewerExamKelasIds(exam.kelas_ids, admin);
  const [students, flags, offlineRows] = await Promise.all([
    listExamStudents(c.env.DB, exam.id, visibleKelas, scope !== null),
    flagsForExam(c.env.DB, exam.id),
    allRows<OfflineEventRow>(
      c.env.DB,
      "SELECT sesi_id, ts, type, detail FROM event_log WHERE ujian_id = ? AND type IN ('OFFLINE_MULAI','OFFLINE_SELESAI') ORDER BY ts ASC",
      exam.id,
    ),
  ]);
  const monitor = buildMonitorRows(
    await expireExamStudentSessions(c.env.DB, students, exam.id, now),
    flags,
    // CSV columns cover flags/timing; the compact device score stays on screen.
    new Map(),
    now,
    settings.heartbeat_sec,
  );
  const offline = offlineTotals(offlineRows, now);
  const csv = buildCsv(
    [
      "nama",
      "kelas",
      "username",
      "token_cadangan_terpakai",
      "mulai",
      "selesai",
      "durasi_efektif",
      "mode_selesai",
      "keluar_paksa",
      "offline_total",
      "flag_anomali",
    ],
    monitor.siswa.map((row) => [
      row.nama_display,
      row.kelas_nama,
      row.username,
      row.backup_token_terpakai,
      wibOrDash(row.started_at),
      wibOrDash(row.finished_at),
      effectiveDurationMinutes(row.started_at, row.finished_at ?? row.ends_at, now),
      modeLabel(row, settings.max_exit_forced),
      row.exit_forced_count,
      row.sesi_id ? String(offline.get(row.sesi_id) ?? 0) : "0",
      row.flags.map((flag) => EVENT_LABELS[flag]).join("; "),
    ]),
  );
  return c.body(csv, 200, csvHeaders(`rekap-ujian-${exam.id}.csv`));
});
