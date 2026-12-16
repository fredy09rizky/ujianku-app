import { Hono } from "hono";
import type { EventType } from "@ujianku/shared";
import {
  EVENT_LABELS,
  formatEventDetail,
  formatWibCsv,
  formatWibHuman,
  nowIso,
  RED_FLAG_EVENT_TYPES,
  UMUM_JURUSAN_KODE,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, first, bindMarks } from "../../lib/db";
import { WorkerError } from "../../lib/errors";
import { getUjianAdmin, viewerExamKelasIds, viewerKelasIds } from "../../lib/exams";
import { escapeHtml, MONOCHROME_LOGO_SVG } from "../../lib/html";
import {
  buildMonitorRows,
  expireExamStudentSessions,
  flagsForExam,
  listExamStudents,
} from "../../lib/monitor";
import { offlineEpisodes, offlineTotals, type OfflineEventRow } from "../../lib/offline";
import { effectiveDurationMinutes, modeLabel } from "../../lib/report";
import { loadSettings } from "../../lib/settings";
import { assertExamView } from "../../lib/session";
import { parsePositiveId } from "../../lib/validate";

export const beritaAcaraRoutes = new Hono<AppEnv>();

interface AnomalyRow {
  ts: string;
  type: EventType;
  detail: string | null;
  nama_display: string | null;
}

interface BackupRow {
  created_at: string;
  nama_display: string;
  admin_nama: string;
}

/**
 * Rows shown in the printed anomaly table. Pre-session events (device check,
 * login from another device) carry no `ujian_id`, so the query below also pairs
 * them to a session of this exam exactly like `presessionFlags` in the monitor.
 */
const ANOMALY_EVENT_TYPES: EventType[] = [
  ...RED_FLAG_EVENT_TYPES,
  "LOGIN_GANTI_PERANGKAT",
];

function durationText(row: { started_at: string | null; ends_at: string | null; finished_at: string | null }, now: string): string {
  if (!row.started_at) {
    return "-";
  }
  return `${effectiveDurationMinutes(row.started_at, row.finished_at ?? row.ends_at, now)} menit`;
}

/** Human-readable offline duration; short gaps stay in seconds. */
function offlineLabel(seconds: number): string {
  return seconds < 60 ? `${seconds} detik` : `${Math.round(seconds / 60)} menit`;
}

beritaAcaraRoutes.get("/ujian/:id/berita-acara", async (c) => {
  const id = parsePositiveId(c.req.param("id"), "ID ujian");
  const exam = await getUjianAdmin(c.env.DB, id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamView(c, exam);
  const settings = await loadSettings(c.env.DB);
  const now = nowIso();
  const admin = c.get("admin");
  const scope = viewerKelasIds(admin);
  // The printed attendance list, anomaly log and backup-token log only contain
  // the students of the guru's assigned classes, even on a multi-class exam
  // (owner decision 8 Dec 2026). The owner sees every class.
  const visibleKelas = viewerExamKelasIds(exam.kelas_ids, admin);
  const kelasFilter =
    scope === null
      ? ""
      : scope.length === 0
        ? "AND 0"
        : `AND s.kelas_id IN (${bindMarks(scope.length)})`;
  const kelasParams = scope ?? [];
  const anomalyKelasFilter =
    scope === null
      ? ""
      : scope.length === 0
        ? "AND e.siswa_id IS NULL"
        : `AND (e.siswa_id IS NULL OR s.kelas_id IN (${bindMarks(scope.length)}))`;
  const anomalyParams = scope ?? [];
  const [students, flags, anomalies, offlineRows, backups, creator] = await Promise.all([
    listExamStudents(c.env.DB, id, visibleKelas, scope !== null),
    flagsForExam(c.env.DB, id),
    allRows<AnomalyRow>(
      c.env.DB,
      `SELECT e.ts, e.type, e.detail, s.nama_display
       FROM event_log e
       LEFT JOIN siswa s ON s.id = e.siswa_id
       WHERE e.type IN (${bindMarks(ANOMALY_EVENT_TYPES.length)})
         AND (
           e.ujian_id = ?
           OR (
             e.sesi_id IS NULL
             AND e.ujian_id IS NULL
             AND EXISTS (
               SELECT 1 FROM sesi_ujian su
               WHERE su.siswa_id = e.siswa_id
                 AND su.ujian_id = ?
                 AND su.started_at IS NOT NULL
                 AND julianday(e.ts) >= julianday(su.started_at, '-2 hours')
                 AND julianday(e.ts) <= julianday(su.started_at)
             )
           )
         )
       ${anomalyKelasFilter}
       ORDER BY e.ts ASC`,
      ...ANOMALY_EVENT_TYPES,
      id,
      id,
      ...anomalyParams,
    ),
    allRows<OfflineEventRow>(
      c.env.DB,
      `SELECT e.sesi_id, e.ts, e.type, e.detail
       FROM event_log e
       JOIN sesi_ujian su ON su.id = e.sesi_id
       JOIN siswa s ON s.id = su.siswa_id
       WHERE e.ujian_id = ? AND e.type IN ('OFFLINE_MULAI','OFFLINE_SELESAI')
       ${kelasFilter}
       ORDER BY e.ts ASC`,
      id,
      ...kelasParams,
    ),
    allRows<BackupRow>(
      c.env.DB,
      `SELECT tc.created_at, s.nama_display, a.nama_display AS admin_nama
       FROM token_cadangan tc
       JOIN sesi_ujian su ON su.id = tc.sesi_id
       JOIN siswa s ON s.id = su.siswa_id
       JOIN admin a ON a.id = tc.issued_by
       WHERE su.ujian_id = ?
       ${kelasFilter}
       ORDER BY tc.created_at ASC`,
      id,
      ...kelasParams,
    ),
    first<{ nama_display: string }>(
      c.env.DB,
      "SELECT nama_display FROM admin WHERE id = ?",
      exam.created_by,
    ),
  ]);
  const monitor = buildMonitorRows(
    await expireExamStudentSessions(c.env.DB, students, id, now),
    flags,
    // The printed report shows flags, not the per-student device score detail.
    new Map(),
    now,
    settings.heartbeat_sec,
  );
  const sorted = [...monitor.siswa].sort((a, b) => {
    const kelasCompare = a.kelas_nama.localeCompare(b.kelas_nama, "id");
    return kelasCompare !== 0 ? kelasCompare : a.nama_display.localeCompare(b.nama_display, "id");
  });
  const namaBySesi = new Map<string, string>();
  for (const row of sorted) {
    if (row.sesi_id) {
      namaBySesi.set(row.sesi_id, row.nama_display);
    }
  }
  // PLAN 18.3: the Catatan column must carry the offline total, and long offline
  // gaps (>= the configured tolerance) are listed as anomalies.
  const offlineBySesi = offlineTotals(offlineRows, now);
  const longOffline = offlineEpisodes(offlineRows, now).filter(
    (episode) => episode.seconds >= settings.offline_tolerance_sec,
  );
  const attendance = sorted
    .map((row, index) => {
      const catatan: string[] = [];
      if (row.exit_forced_count > 0) {
        catatan.push(`Keluar paksa ${row.exit_forced_count}x`);
      }
      const offlineSeconds = row.sesi_id ? (offlineBySesi.get(row.sesi_id) ?? 0) : 0;
      if (offlineSeconds > 0) {
        catatan.push(`Offline total ${offlineLabel(offlineSeconds)}`);
      }
      if (row.flags.length > 0) {
        catatan.push(row.flags.map((flag) => EVENT_LABELS[flag]).join(", "));
      }
      return `<tr>
        <td class="num">${index + 1}</td>
        <td>${escapeHtml(row.nama_display)}</td>
        <td class="mono">${escapeHtml(row.username)}</td>
        <td class="mono">${row.started_at ? escapeHtml(formatWibCsv(row.started_at)) : "-"}</td>
        <td class="mono">${row.finished_at ? escapeHtml(formatWibCsv(row.finished_at)) : "-"}</td>
        <td>${escapeHtml(durationText(row, now))}</td>
        <td>${escapeHtml(modeLabel(row, settings.max_exit_forced))}</td>
        <td>${escapeHtml(catatan.join("; ") || "-")}</td>
      </tr>`;
    })
    .join("");
  const anomalyEntries = [
    ...anomalies.map((row) => ({
      ts: row.ts,
      nama: row.nama_display ?? "-",
      label: EVENT_LABELS[row.type] ?? row.type,
      detail: formatEventDetail(row.type, row.detail),
    })),
    ...longOffline.map((episode) => ({
      ts: episode.started_at,
      nama: namaBySesi.get(episode.sesi_id) ?? "-",
      label: "Offline panjang",
      detail:
        episode.ended_at === null
          ? `${offlineLabel(episode.seconds)} (belum tersambung kembali)`
          : offlineLabel(episode.seconds),
    })),
  ].sort((a, b) => a.ts.localeCompare(b.ts));
  const anomalyRows =
    anomalyEntries.length === 0
      ? `<tr><td colspan="4" class="empty">Tidak ada anomali tercatat.</td></tr>`
      : anomalyEntries
          .map(
            (entry) => `<tr>
              <td class="mono">${escapeHtml(formatWibCsv(entry.ts))}</td>
              <td>${escapeHtml(entry.nama)}</td>
              <td>${escapeHtml(entry.label)}</td>
              <td class="small">${escapeHtml(entry.detail)}</td>
            </tr>`,
          )
          .join("");
  const backupRows =
    backups.length === 0
      ? `<tr><td colspan="3" class="empty">Tidak ada token cadangan yang diterbitkan.</td></tr>`
      : backups
          .map(
            (row) => `<tr>
              <td class="mono">${escapeHtml(formatWibCsv(row.created_at))}</td>
              <td>${escapeHtml(row.nama_display)}</td>
              <td>${escapeHtml(row.admin_nama)}</td>
            </tr>`,
          )
          .join("");
  const kelasLabel =
    exam.kelas_nama.length > 0 ? exam.kelas_nama.join(", ") : UMUM_JURUSAN_KODE;
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Berita Acara - ${escapeHtml(exam.judul)}</title>
<style>
  @page { size: A4; margin: 16mm 13mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, "Segoe UI", Arial, sans-serif; color: #0A0A0A; font-size: 11px; line-height: 1.45; }
  .sheet { max-width: 186mm; margin: 0 auto; padding: 8mm 0; }
  header { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #0A0A0A; padding-bottom: 10px; }
  header .brand { width: 46px; height: 46px; }
  header h1 { margin: 0; font-size: 18px; letter-spacing: 0.2px; }
  header p { margin: 2px 0 0; color: #52525B; font-size: 10px; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.6px; margin: 18px 0 6px; }
  .meta { width: 100%; border-collapse: collapse; margin-top: 12px; }
  .meta td { padding: 3px 0; vertical-align: top; }
  .meta td:first-child { width: 34mm; color: #52525B; }
  table.data { width: 100%; border-collapse: collapse; margin-top: 6px; }
  table.data th, table.data td { border: 1px solid #D4D4D8; padding: 4px 5px; vertical-align: top; }
  table.data th { background: #FAFAFA; text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.3px; }
  table.data tr { page-break-inside: avoid; }
  table.data thead { display: table-header-group; }
  .num { width: 8mm; text-align: right; }
  .mono { font-family: "JetBrains Mono", Consolas, monospace; font-size: 10px; }
  .small { font-size: 9px; color: #52525B; word-break: break-word; }
  .empty { text-align: center; color: #52525B; padding: 10px; }
  .signatures { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8mm; margin-top: 22mm; page-break-inside: avoid; }
  .signature { text-align: center; }
  .signature .line { margin-top: 22mm; border-top: 1px solid #0A0A0A; padding-top: 4px; }
  footer { margin-top: 16mm; border-top: 1px solid #E4E4E7; padding-top: 6px; color: #52525B; font-size: 9px; display: flex; justify-content: space-between; }
  .document-code { color: #52525B; font-size: 9px; margin-top: 4px; }
  /* Running footer repeated on EVERY printed sheet, so a loose page can be
     identified and put back in order. Chrome does not support @page margin
     boxes, so absolute "Halaman n dari m" comes from the browser print dialog
     (Headers and footers); this marker carries the document identity instead. */
  .page-marker { position: fixed; bottom: -12mm; left: 0; right: 0; display: none;
    font-size: 8.5px; color: #52525B; justify-content: space-between;
    border-top: 1px solid #E4E4E7; padding-top: 2px; }
  @media print { .page-marker { display: flex; } }
  @media screen { body { background: #F4F4F5; } .sheet { background: #fff; padding: 12mm; margin: 16px auto; box-shadow: 0 1px 3px rgba(0,0,0,.12); } }
</style>
</head>
<body>
<div class="sheet">
  <header>
    <div class="brand">${MONOCHROME_LOGO_SVG}</div>
    <div>
      <h1>BERITA ACARA UJIAN HARIAN</h1>
      <p>${escapeHtml(exam.mapel)} &middot; ${escapeHtml(kelasLabel)}</p>
    </div>
  </header>
  <table class="meta">
    <tr><td>Judul ujian</td><td><strong>${escapeHtml(exam.judul)}</strong></td></tr>
    <tr><td>Mata pelajaran</td><td>${escapeHtml(exam.mapel)}</td></tr>
    <tr><td>Kelas / Jurusan</td><td>${escapeHtml(kelasLabel)}</td></tr>
    <tr><td>Jadwal</td><td class="mono">${escapeHtml(formatWibHuman(exam.window_start))} &ndash; ${escapeHtml(formatWibHuman(exam.window_end))} WIB</td></tr>
    <tr><td>Batas waktu</td><td>Semua siswa berhenti di jadwal tutup</td></tr>
    <tr><td>Guru / pembuat</td><td>${escapeHtml(creator?.nama_display ?? "-")}</td></tr>
    <tr><td>Dicetak</td><td class="mono">${escapeHtml(formatWibHuman(now))} WIB</td></tr>
  </table>

  <h2>Tabel Kehadiran</h2>
  <table class="data">
    <thead>
      <tr><th class="num">No</th><th>Nama</th><th>Username</th><th>Mulai (WIB)</th><th>Selesai (WIB)</th><th>Durasi Efektif</th><th>Mode Selesai</th><th>Catatan</th></tr>
    </thead>
    <tbody>${attendance}</tbody>
  </table>

  <h2>Anomali Tercatat</h2>
  <table class="data">
    <thead><tr><th>Waktu (WIB)</th><th>Nama</th><th>Kejadian</th><th>Detail</th></tr></thead>
    <tbody>${anomalyRows}</tbody>
  </table>

  <h2>Token Cadangan yang Diterbitkan</h2>
  <table class="data">
    <thead><tr><th>Waktu (WIB)</th><th>Untuk siswa</th><th>Diterbitkan oleh</th></tr></thead>
    <tbody>${backupRows}</tbody>
  </table>

  <div class="signatures">
    <div class="signature"><div class="line">Guru Pengawas</div></div>
    <div class="signature"><div class="line">Guru Mata Pelajaran</div></div>
    <div class="signature"><div class="line">Kepala Program</div></div>
  </div>
  <footer>
    <span>Dihasilkan otomatis oleh AdminUjian</span>
    <span>${escapeHtml(formatWibHuman(now))} WIB</span>
  </footer>
  <div class="document-code">Ujian #${exam.id} &middot; ${escapeHtml(formatWibCsv(now))} &middot; AdminUjian</div>
</div>
<div class="page-marker">
  <span>Ujian #${exam.id} &middot; ${escapeHtml(exam.judul)} &middot; ${escapeHtml(kelasLabel)}</span>
  <span>Dicetak ${escapeHtml(formatWibHuman(now))} WIB</span>
</div>
</body>
</html>`;
  return c.body(html, 200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
});
