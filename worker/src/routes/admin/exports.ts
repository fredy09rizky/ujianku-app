import { Hono } from "hono";
import type { EventType, MonitorSiswaRow } from "@ujianku/shared";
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
import { buildMonitorRows, flagsForExam, listExamStudents } from "../../lib/monitor";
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

interface OfflineEventRow {
  sesi_id: string | null;
  ts: string;
  type: EventType;
  detail: string | null;
}

function detailDuration(detail: string | null): number | null {
  if (!detail) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(detail);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const value = record.duration_sec;
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      return Math.round(value);
    }
    return null;
  } catch {
    return null;
  }
}

function offlineTotals(rows: OfflineEventRow[], now: string): Map<string, number> {
  const totals = new Map<string, number>();
  const open = new Map<string, string>();
  for (const row of rows) {
    if (!row.sesi_id) {
      continue;
    }
    if (row.type === "OFFLINE_MULAI") {
      open.set(row.sesi_id, row.ts);
    } else if (row.type === "OFFLINE_SELESAI") {
      const started = open.get(row.sesi_id);
      const reported = detailDuration(row.detail);
      const seconds =
        reported ??
        (started ? Math.max(0, Math.round((Date.parse(row.ts) - Date.parse(started)) / 1000)) : 0);
      totals.set(row.sesi_id, (totals.get(row.sesi_id) ?? 0) + seconds);
      open.delete(row.sesi_id);
    }
  }
  for (const [sesiId, started] of open) {
    const seconds = Math.max(0, Math.round((Date.parse(now) - Date.parse(started)) / 1000));
    totals.set(sesiId, (totals.get(sesiId) ?? 0) + seconds);
  }
  return totals;
}

/**
 * Human-readable finish mode for the CSV export. The enum is never shown raw
 * (PLAN 14.1 #2: all user-facing text is Indonesian).
 */
function modeLabel(row: MonitorSiswaRow): string {
  const mode = row.finish_mode;
  if (mode) {
    switch (mode) {
      case "MANUAL":
        return "Manual";
      case "AUTO":
        return "Otomatis";
      case "EXPIRED":
        return "Waktu habis";
      case "LOCKED":
        return "Terkunci (keluar 3x)";
      case "ADMIN_CANCEL":
        return "Dibatalkan admin";
      default:
        return mode;
    }
  }
  switch (row.status) {
    case "BELUM_MULAI":
      return "Belum mulai";
    case "BERJALAN":
      return "Berjalan";
    case "TERPUTUS":
      return "Terputus";
    case "TERKUNCI":
      return "Terkunci";
    case "SELESAI":
      return "Selesai";
    case "WAKTU_HABIS":
      return "Waktu habis";
    case "DIBATALKAN":
      return "Dibatalkan";
    default:
      return row.status;
  }
}

function durationMinutes(row: MonitorSiswaRow, now: string): string {
  if (!row.started_at) {
    return "-";
  }
  const endIso = row.finished_at ?? row.ends_at;
  if (!endIso) {
    return "-";
  }
  const endMs = Math.min(Date.parse(endIso), Date.parse(now));
  const minutes = Math.max(0, Math.round((endMs - Date.parse(row.started_at)) / 60_000));
  return String(minutes);
}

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
  const monitor = buildMonitorRows(students, flags, now, settings.heartbeat_sec);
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
      durationMinutes(row, now),
      modeLabel(row),
      row.exit_forced_count,
      row.sesi_id ? String(offline.get(row.sesi_id) ?? 0) : "0",
      row.flags.map((flag) => EVENT_LABELS[flag]).join("; "),
    ]),
  );
  return c.body(csv, 200, csvHeaders(`rekap-ujian-${exam.id}.csv`));
});
