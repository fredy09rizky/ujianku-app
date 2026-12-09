import type { D1Database } from "@cloudflare/workers-types";
import type {
  DeviceRiskDetail,
  EffectiveSesiStatus,
  EventType,
  FinishMode,
  MonitorRingkasan,
  MonitorSiswaRow,
  SesiStatus,
  SuspectReason,
} from "@ujianku/shared";
import { RED_FLAG_EVENT_TYPES } from "@ujianku/shared";
import { allRows, bindMarks } from "./db";
import { derivedStatus, expireSesiBatch, remainingSeconds, type SesiRow } from "./sesi";

export interface ExamStudentRow {
  siswa_id: number;
  nama_display: string;
  username: string;
  kelas_nama: string;
  jurusan_kode: string;
  /** How many backup tokens the student's session already consumed. */
  backup_token_terpakai: number;
  sesi_id: string | null;
  started_at: string | null;
  ends_at: string | null;
  status: SesiStatus | null;
  /** NULL when the student has no session yet (LEFT JOIN), normalised on output. */
  exit_forced_count: number | null;
  extra_time_sec: number | null;
  last_beat_at: string | null;
  finished_at: string | null;
  finish_mode: FinishMode | null;
  submitted_detected: number;
}

export async function listExamStudents(
  db: D1Database,
  ujianId: number,
  kelasIds: number[],
  /**
   * When true the result is limited to the given classes only. A guru uses this
   * so students from classes outside their assignment never appear (even when a
   * token/session row exists for them on a multi-class exam); the owner passes
   * false and also sees students that joined the exam outside its class list.
   */
  onlyAssigned = false,
): Promise<ExamStudentRow[]> {
  if (kelasIds.length === 0) {
    return [];
  }
  const kelasWhere = onlyAssigned
    ? `s.kelas_id IN (${bindMarks(kelasIds.length)})`
    : `(s.kelas_id IN (${bindMarks(kelasIds.length)})
            OR t.id IS NOT NULL OR su.id IS NOT NULL)`;
  return allRows<ExamStudentRow>(
    db,
    `SELECT s.id AS siswa_id, s.nama_display, s.username,
            k.nama AS kelas_nama, j.kode AS jurusan_kode,
            COALESCE((
              SELECT COUNT(*) FROM token_cadangan tc
              WHERE tc.sesi_id = su.id AND tc.used_at IS NOT NULL
            ), 0) AS backup_token_terpakai,
            su.id AS sesi_id, su.started_at, su.ends_at, su.status,
            su.exit_forced_count, su.extra_time_sec, su.last_beat_at,
            su.finished_at, su.finish_mode, su.submitted_detected
     FROM siswa s
     JOIN kelas k ON k.id = s.kelas_id
     JOIN jurusan j ON j.id = k.jurusan_id
     LEFT JOIN token t ON t.ujian_id = ? AND t.siswa_id = s.id
     LEFT JOIN sesi_ujian su ON su.id = (
       SELECT su2.id FROM sesi_ujian su2
       WHERE su2.siswa_id = s.id AND su2.ujian_id = ?
       ORDER BY su2.started_at DESC LIMIT 1
     )
     WHERE ${kelasWhere}
     ORDER BY k.nama ASC, s.nama_display ASC`,
    ujianId,
    ujianId,
    ...kelasIds,
  );
}

/** Events the monitor needs: red flags plus the ones used for suspect markers. */
const MONITOR_EVENT_TYPES: EventType[] = [
  ...RED_FLAG_EVENT_TYPES,
  "LOGIN_GANTI_PERANGKAT",
  "CLAIM_GAGAL",
];

/**
 * Events that happen BEFORE a session exists (device checks, a login from
 * another device, failed token attempts). They carry no `sesi_id`, so without
 * pairing they would never reach the teacher monitor, and the suspect markers
 * `DEVICE_CHANGED` / `REPEATED_CLAIM_FAILURE` could never appear.
 *
 * They are attached to the session the same student opened shortly afterwards
 * (at most two hours before it started), which is the window a preflight or a
 * fresh login realistically happens in. See DECISIONS 2026-12-01.
 */
const PRESESSION_FLAG_EVENTS: EventType[] = [
  "EMULATOR_BLOKIR",
  "ROOT_BLOKIR",
  "USER_CA_BLOKIR",
  "SIGNATURE_BLOKIR",
  "PREFLIGHT_TAK_LENGKAP",
  // A suspicious-but-allowed device check also happens before any session
  // exists; pairing it keeps the teacher marker next to the student.
  "PERANGKAT_MENCURIGAKAN",
  // A split-screen/clock problem found at preflight or at claim has no session
  // yet; pairing it is what makes it visible on the monitor (owner policy).
  "MULTI_WINDOW",
  "CLOCK_TAMPER",
  "LOGIN_GANTI_PERANGKAT",
  "CLAIM_GAGAL",
];

async function presessionFlags(
  db: D1Database,
  ujianId: number,
): Promise<Map<string, EventType[]>> {
  const rows = await allRows<{ sesi_id: string; type: EventType }>(
    db,
    `SELECT su.id AS sesi_id, e.type
     FROM event_log e
     JOIN sesi_ujian su ON su.siswa_id = e.siswa_id AND su.ujian_id = ?
     WHERE e.sesi_id IS NULL
       AND e.type IN (${bindMarks(PRESESSION_FLAG_EVENTS.length)})
       AND (e.ujian_id IS NULL OR e.ujian_id = su.ujian_id)
       AND su.started_at IS NOT NULL
       AND julianday(e.ts) >= julianday(su.started_at, '-2 hours')
       AND julianday(e.ts) <= julianday(su.started_at)
     GROUP BY su.id, e.type`,
    ujianId,
    ...PRESESSION_FLAG_EVENTS,
  );
  const map = new Map<string, EventType[]>();
  for (const row of rows) {
    const list = map.get(row.sesi_id) ?? [];
    if (!list.includes(row.type)) {
      list.push(row.type);
    }
    map.set(row.sesi_id, list);
  }
  return map;
}

export async function flagsForExam(
  db: D1Database,
  ujianId: number,
): Promise<Map<string, EventType[]>> {
  const rows = await allRows<{ sesi_id: string | null; type: EventType }>(
    db,
    `SELECT e.sesi_id, e.type FROM event_log e
     WHERE e.ujian_id = ? AND e.sesi_id IS NOT NULL
       AND e.type IN (${bindMarks(MONITOR_EVENT_TYPES.length)})
     GROUP BY e.sesi_id, e.type`,
    ujianId,
    ...MONITOR_EVENT_TYPES,
  );
  const map = new Map<string, EventType[]>();
  for (const row of rows) {
    if (!row.sesi_id) {
      continue;
    }
    const list = map.get(row.sesi_id) ?? [];
    list.push(row.type);
    map.set(row.sesi_id, list);
  }
  for (const [sesiId, types] of await presessionFlags(db, ujianId)) {
    const list = map.get(sesiId) ?? [];
    for (const type of types) {
      if (!list.includes(type)) {
        list.push(type);
      }
    }
    map.set(sesiId, list);
  }
  return map;
}

/** Events whose `detail` may carry the compact `{skor, flags}` device result. */
const DEVICE_RISK_EVENT_TYPES: EventType[] = [
  "EMULATOR_BLOKIR",
  "ROOT_BLOKIR",
  "PERANGKAT_MENCURIGAKAN",
];

function parseDeviceRisk(detail: string | null): DeviceRiskDetail | null {
  if (detail === null) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(detail);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const skor = record.skor;
    const flags = record.flags;
    if (typeof skor !== "number" || !Number.isFinite(skor)) {
      return null;
    }
    if (!Array.isArray(flags) || !flags.every((flag) => typeof flag === "string")) {
      return null;
    }
    return {
      skor: Math.round(skor),
      // The detail is written by our own scoring module, whose flag set is bounded
      // by the rules (~30 keys). Keep a generous cap for corrupted/legacy rows so
      // the teacher panel can show every reason instead of an arbitrary subset.
      flags: flags.slice(0, 32),
    };
  } catch {
    return null;
  }
}

/**
 * Latest device-check detail (`{skor, flags}`) per session, so the monitor can
 * show the teacher WHY a device was flagged instead of only a generic badge.
 *
 * It follows the same two sources as the flags: events attached to a session and
 * pre-session events (no `sesi_id`) paired to the session the student opened
 * within the following two hours. Legacy events without a score are ignored.
 */
export async function deviceRiskForExam(
  db: D1Database,
  ujianId: number,
): Promise<Map<string, DeviceRiskDetail>> {
  const map = new Map<string, DeviceRiskDetail>();
  const attached = await allRows<{ sesi_id: string; detail: string | null }>(
    db,
    `SELECT e.sesi_id, e.detail FROM event_log e
     WHERE e.ujian_id = ? AND e.sesi_id IS NOT NULL
       AND e.type IN (${bindMarks(DEVICE_RISK_EVENT_TYPES.length)})
     ORDER BY e.id ASC`,
    ujianId,
    ...DEVICE_RISK_EVENT_TYPES,
  );
  for (const row of attached) {
    const detail = parseDeviceRisk(row.detail);
    if (detail) {
      map.set(row.sesi_id, detail);
    }
  }
  const presession = await allRows<{ sesi_id: string; detail: string | null }>(
    db,
    `SELECT su.id AS sesi_id, e.detail
     FROM event_log e
     JOIN sesi_ujian su ON su.siswa_id = e.siswa_id AND su.ujian_id = ?
     WHERE e.sesi_id IS NULL
       AND e.type IN (${bindMarks(DEVICE_RISK_EVENT_TYPES.length)})
       AND (e.ujian_id IS NULL OR e.ujian_id = su.ujian_id)
       AND su.started_at IS NOT NULL
       AND julianday(e.ts) >= julianday(su.started_at, '-2 hours')
       AND julianday(e.ts) <= julianday(su.started_at)
     ORDER BY e.id ASC`,
    ujianId,
    ...DEVICE_RISK_EVENT_TYPES,
  );
  // Ascending order means the latest detail overwrites older ones.
  for (const row of presession) {
    const detail = parseDeviceRisk(row.detail);
    if (detail) {
      map.set(row.sesi_id, detail);
    }
  }
  return map;
}

/**
 * Detects inconsistencies the server can verify on its own, so a modified APK
 * that self-reports a "clean" preflight still leaves a trace for the teacher.
 *
 * These are advisory markers only — never a block (DECISIONS 2026-11-30).
 */
export function suspectReasons(
  row: ExamStudentRow,
  flags: EventType[],
): SuspectReason[] {
  const reasons: SuspectReason[] = [];
  const hasPreflightBlockEvent = flags.some(
    (type) =>
      type === "EMULATOR_BLOKIR" ||
      type === "ROOT_BLOKIR" ||
      type === "USER_CA_BLOKIR" ||
      type === "SIGNATURE_BLOKIR",
  );
  const hasRuntimeAnomaly = flags.some(
    (type) =>
      type === "CLOCK_TAMPER" ||
      type === "MULTI_WINDOW" ||
      type === "SCREENSHOT_ATTEMPT" ||
      type === "KIOSK_EXIT_ATTEMPT" ||
      type === "EXIT_FORCED",
  );
  // A device that claims to be clean yet produces runtime anomalies is the shape
  // of a tampered client.
  if (!hasPreflightBlockEvent && hasRuntimeAnomaly) {
    reasons.push("SELF_REPORT_CLEAN_BUT_ANOMALY");
  }
  if (flags.includes("LOGIN_GANTI_PERANGKAT")) {
    reasons.push("DEVICE_CHANGED");
  }
  if (flags.includes("CLAIM_GAGAL")) {
    reasons.push("REPEATED_CLAIM_FAILURE");
  }
  if ((row.exit_forced_count ?? 0) > 0 && flags.includes("CLOCK_TAMPER")) {
    reasons.push("UNUSUAL_CLOCK_JUMP");
  }
  return reasons;
}

export function toSesiRow(row: ExamStudentRow): SesiRow | null {
  if (!row.sesi_id || !row.status || !row.started_at || !row.ends_at) {
    return null;
  }
  return {
    id: row.sesi_id,
    token_id: 0,
    siswa_id: row.siswa_id,
    ujian_id: 0,
    device_fp: "",
    started_at: row.started_at,
    ends_at: row.ends_at,
    status: row.status,
    exit_forced_count: row.exit_forced_count ?? 0,
    extra_time_sec: row.extra_time_sec ?? 0,
    last_beat_at: row.last_beat_at,
    finished_at: row.finished_at,
    finish_mode: row.finish_mode,
    submitted_detected: row.submitted_detected,
    created_at: row.started_at,
  };
}

/**
 * Persists expiry for a batch of exam students and returns their rows with the
 * new status fields applied. Shared by the monitor poll, the CSV recap and the
 * berita acara so a session that just ran out of time is shown consistently.
 */
export async function expireExamStudentSessions(
  db: D1Database,
  students: ExamStudentRow[],
  ujianId: number,
  now: string,
): Promise<ExamStudentRow[]> {
  const sesiRows: SesiRow[] = [];
  const bySesiId = new Map<string, ExamStudentRow>();
  for (const student of students) {
    const mapped = toSesiRow(student);
    if (mapped) {
      sesiRows.push({ ...mapped, ujian_id: ujianId });
      bySesiId.set(mapped.id, student);
    }
  }
  const fresh = await expireSesiBatch(db, sesiRows, now);
  if (fresh.length === 0) {
    return students;
  }
  const updates = new Map<string, SesiRow>();
  for (const row of fresh) {
    updates.set(row.id, row);
  }
  return students.map((student) => {
    if (!student.sesi_id) {
      return student;
    }
    const updated = updates.get(student.sesi_id);
    return updated
      ? {
          ...student,
          status: updated.status,
          finished_at: updated.finished_at,
          finish_mode: updated.finish_mode,
        }
      : student;
  });
}

export function buildMonitorRows(
  rows: ExamStudentRow[],
  flags: Map<string, EventType[]>,
  deviceRisk: Map<string, DeviceRiskDetail>,
  now: string,
  heartbeatSec: number,
): { siswa: MonitorSiswaRow[]; ringkasan: MonitorRingkasan } {
  const siswa: MonitorSiswaRow[] = [];
  const ringkasan: MonitorRingkasan = {
    total: rows.length,
    belum_mulai: 0,
    berjalan: 0,
    terputus: 0,
    terkunci: 0,
    selesai: 0,
    waktu_habis: 0,
    dibatalkan: 0,
  };
  for (const row of rows) {
    const sesi = toSesiRow(row);
    let status: EffectiveSesiStatus = "BELUM_MULAI";
    let remaining: number | null = null;
    if (sesi) {
      status = derivedStatus(sesi, now, heartbeatSec);
      remaining =
        status === "BERJALAN" || status === "TERPUTUS" || status === "TERKUNCI"
          ? remainingSeconds(sesi, now)
          : 0;
    }
    switch (status) {
      case "BELUM_MULAI":
        ringkasan.belum_mulai += 1;
        break;
      case "BERJALAN":
        ringkasan.berjalan += 1;
        break;
      case "TERPUTUS":
        ringkasan.terputus += 1;
        break;
      case "TERKUNCI":
        ringkasan.terkunci += 1;
        break;
      case "SELESAI":
        ringkasan.selesai += 1;
        break;
      case "WAKTU_HABIS":
        ringkasan.waktu_habis += 1;
        break;
      case "DIBATALKAN":
        ringkasan.dibatalkan += 1;
        break;
      default:
        break;
    }
    const rowFlags = row.sesi_id ? (flags.get(row.sesi_id) ?? []) : [];
    siswa.push({
      siswa_id: row.siswa_id,
      nama_display: row.nama_display,
      username: row.username,
      kelas_nama: row.kelas_nama,
      jurusan_kode: row.jurusan_kode,
      sesi_id: row.sesi_id,
      status,
      started_at: row.started_at,
      ends_at: row.ends_at,
      remaining_sec: remaining,
      // The public MonitorSiswaRow contract uses numbers, so a student without a
      // session (LEFT JOIN -> NULL) must be normalised to 0. Sending null made
      // the admin response validator reject the whole monitor page.
      exit_forced_count: row.exit_forced_count ?? 0,
      extra_time_sec: row.extra_time_sec ?? 0,
      last_beat_at: row.last_beat_at,
      finished_at: row.finished_at,
      finish_mode: row.finish_mode,
      submitted_detected: row.submitted_detected === 1,
      backup_token_terpakai: row.backup_token_terpakai,
      flags: rowFlags,
      device_risk: row.sesi_id ? (deviceRisk.get(row.sesi_id) ?? null) : null,
      suspect: suspectReasons(row, rowFlags),
    });
  }
  return { siswa, ringkasan };
}
