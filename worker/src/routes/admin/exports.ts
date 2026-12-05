import { Hono } from "hono";
import type { EventType } from "@ujianku/shared";
import {
  EVENT_LABELS,
  formatWibCsv,
  nowIso,
  ujianIdQuerySchema,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows } from "../../lib/db";
import { WorkerError } from "../../lib/errors";
import { getUjianAdmin } from "../../lib/exams";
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
import { parseQuery } from "../../lib/validate";

export const exportRoutes = new Hono<AppEnv>();

interface ActivityRow {
  ts: string;
  nama_display: string | null;
  kelas_nama: string | null;
  username: string | null;
  type: EventType;
  detail: string | null;
}

exportRoutes.get("/export/aktivitas", async (c) => {
  const query = parseQuery(c, ujianIdQuerySchema);
  const exam = await getUjianAdmin(c.env.DB, query.ujian_id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  const rows = await allRows<ActivityRow>(
    c.env.DB,
    `SELECT e.ts, s.nama_display, k.nama AS kelas_nama, s.username, e.type, e.detail
     FROM event_log e
     LEFT JOIN siswa s ON s.id = e.siswa_id
     LEFT JOIN kelas k ON k.id = s.kelas_id
     WHERE e.ujian_id = ?
     ORDER BY e.ts ASC`,
    exam.id,
  );
  const csv = buildCsv(
    ["waktu_wib", "nama", "kelas", "username", "tipe_event", "detail"],
    rows.map((row) => [
      formatWibCsv(row.ts),
      row.nama_display ?? "-",
      row.kelas_nama ?? "-",
      row.username ?? "-",
      row.type,
      row.detail ?? "",
    ]),
  );
  return c.body(csv, 200, csvHeaders(`aktivitas-ujian-${exam.id}.csv`));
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
  const now = nowIso();
  const settings = await loadSettings(c.env.DB);
  const [students, flags, offlineRows] = await Promise.all([
    listExamStudents(c.env.DB, exam.id, exam.kelas_ids),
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
    now,
    settings.heartbeat_sec,
  );
  const offline = offlineTotals(offlineRows, now);
  const csv = buildCsv(
    [
      "nama",
      "kelas",
      "username",
      "token_status",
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
      row.token_status,
      wibOrDash(row.started_at),
      wibOrDash(row.finished_at),
      effectiveDurationMinutes(row.started_at, row.finished_at ?? row.ends_at, now),
      modeLabel(row),
      row.exit_forced_count,
      row.sesi_id ? String(offline.get(row.sesi_id) ?? 0) : "0",
      row.flags.map((flag) => EVENT_LABELS[flag]).join("; "),
    ]),
  );
  return c.body(csv, 200, csvHeaders(`rekap-ujian-${exam.id}.csv`));
});
