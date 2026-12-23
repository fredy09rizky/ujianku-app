import { Hono } from "hono";
import type {
  BackupTokenData,
  EventRow,
  ExtraTimeData,
  MonitorData,
} from "@ujianku/shared";
import {
  addSecondsIso,
  backupTokenRequestSchema,
  eventsQuerySchema,
  extraTimeSchema,
  monitorQuerySchema,
  nowIso,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, bindMarks, first, type DbValue } from "../../lib/db";
import { writeEvent } from "../../lib/audit";
import { WorkerError } from "../../lib/errors";
import {
  assertViewerSiswaKelas,
  closeExpiredExams,
  examScopeSql,
  getUjianAdmin,
  getUjianRow,
  viewerExamKelasIds,
  viewerKelasIds,
  type ExamViewer,
} from "../../lib/exams";
import {
  buildMonitorRows,
  deviceRiskForExam,
  expireExamStudentSessions,
  flagsForExam,
  listExamStudents,
} from "../../lib/monitor";
import {
  expireSesiIfNeeded,
  getSesi,
  isActiveSesiStatus,
} from "../../lib/sesi";
import { loadSettings } from "../../lib/settings";
import { assertExamView, isOwner } from "../../lib/session";
import { createBackupToken } from "../../lib/tokens";
import { ok } from "../../lib/response";
import { parseBody, parseQuery } from "../../lib/validate";

export const monitorRoutes = new Hono<AppEnv>();

interface EventFilter {
  ujianId?: number;
  siswaId?: number;
  type?: string;
  since?: string;
  from?: string;
  until?: string;
  after?: EventCursor;
  before?: EventCursor;
  limit: number;
  order: "asc" | "desc";
  /** Guru scope: only events that belong to exams they may see. */
  viewer?: ExamViewer;
  /**
   * Guru class scope: only events of students in these classes (plus events with
   * no student, such as exam-level admin actions) are returned. `null` = owner.
   */
  kelasScope?: number[] | null;
}

/** Keyset pagination cursor: (ts, id). */
interface EventCursor {
  ts: string;
  id: number;
}

function encodeCursor(cursor: EventCursor): string {
  return `${cursor.ts}|${cursor.id}`;
}

function decodeCursor(raw: string | undefined): EventCursor | null {
  if (!raw) {
    return null;
  }
  const index = raw.lastIndexOf("|");
  if (index <= 0) {
    return null;
  }
  const ts = raw.slice(0, index);
  const id = Number(raw.slice(index + 1));
  if (Number.isNaN(Date.parse(ts)) || !Number.isInteger(id) || id < 0) {
    return null;
  }
  return { ts, id };
}

async function listEvents(db: D1Database, filter: EventFilter): Promise<EventRow[]> {
  const conditions: string[] = [];
  const params: DbValue[] = [];
  if (filter.ujianId) {
    conditions.push("e.ujian_id = ?");
    params.push(filter.ujianId);
  }
  if (filter.viewer) {
    const scope = examScopeSql(filter.viewer);
    // A guru may see exam events for exams in scope, plus pre-exam events
    // (login/preflight) of their own students. Events with neither an exam nor a
    // student are global admin actions and must stay owner-only.
    //
    // Owner decision 24 Dec 2026: the pre-exam branch no longer widens the scope
    // beyond the guru's classes. The `kelasScope` block below already restricts
    // student events to the guru's classes (NULL student for exam-level rows), so
    // this branch only has to allow rows without an exam.
    conditions.push(
      `(e.ujian_id IN (SELECT u.id FROM ujian u WHERE ${scope.sql})
        OR (e.ujian_id IS NULL AND e.siswa_id IS NOT NULL))`,
    );
    params.push(...scope.params);
  }
  // The activity feed is student data too: a guru must not see the events of a
  // student from a class outside their assignment on a multi-class exam.
  if (filter.kelasScope !== undefined && filter.kelasScope !== null) {
    if (filter.kelasScope.length === 0) {
      conditions.push("e.siswa_id IS NULL");
    } else {
      conditions.push(
        `(e.siswa_id IS NULL OR s.kelas_id IN (${bindMarks(filter.kelasScope.length)}))`,
      );
      params.push(...filter.kelasScope);
    }
  }
  if (filter.siswaId) {
    conditions.push("e.siswa_id = ?");
    params.push(filter.siswaId);
  }
  if (filter.type) {
    conditions.push("e.type = ?");
    params.push(filter.type);
  }
  if (filter.after) {
    // Keyset: strictly after (ts, id). Two events sharing a millisecond are
    // still delivered in order because the id breaks the tie.
    conditions.push("(e.ts > ? OR (e.ts = ? AND e.id > ?))");
    params.push(filter.after.ts, filter.after.ts, filter.after.id);
  } else if (filter.before) {
    // Keyset for the "load older rows" button (descending order).
    conditions.push("(e.ts < ? OR (e.ts = ? AND e.id < ?))");
    params.push(filter.before.ts, filter.before.ts, filter.before.id);
  } else if (filter.since) {
    conditions.push("e.ts > ?");
    params.push(filter.since);
  }
  if (filter.from) {
    conditions.push("e.ts >= ?");
    params.push(filter.from);
  }
  if (filter.until) {
    conditions.push("e.ts <= ?");
    params.push(filter.until);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const order = filter.order === "asc" ? "ASC" : "DESC";
  return allRows<EventRow>(
    db,
    `SELECT e.id, e.sesi_id, e.siswa_id, e.ujian_id, e.ts, e.type, e.detail,
            s.nama_display AS siswa_nama, k.nama AS kelas_nama,
            uj.judul AS ujian_judul
     FROM event_log e
     LEFT JOIN siswa s ON s.id = e.siswa_id
     LEFT JOIN kelas k ON k.id = s.kelas_id
     LEFT JOIN ujian uj ON uj.id = e.ujian_id
     ${where}
     ORDER BY e.ts ${order}, e.id ${order}
     LIMIT ?`,
    ...params,
    filter.limit,
  );
}

monitorRoutes.get("/monitor", async (c) => {
  const query = parseQuery(c, monitorQuerySchema);
  // Validate the cursor before the monitor queries run: a malformed cursor must
  // be rejected immediately instead of after the expensive student/flag reads.
  const after = decodeCursor(query.cursor);
  if (query.cursor && !after) {
    // A malformed cursor used to be ignored, which made listEvents return the
    // first 200 events from the beginning and replay old red-flag toasts.
    throw new WorkerError("VALIDASI_GAGAL", "Cursor monitor tidak valid.", 400);
  }
  // A closed window must show up as SELESAI in the monitor header too.
  await closeExpiredExams(c.env.DB, nowIso());
  const exam = await getUjianAdmin(c.env.DB, query.ujian_id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamView(c, exam);
  const now = nowIso();
  const settings = await loadSettings(c.env.DB);
  const admin = c.get("admin");
  // Monitor rows are limited to the guru's assigned classes (owner decision
  // 8 Dec 2026); the owner sees every class of the exam.
  const scope = viewerKelasIds(admin);
  const visibleKelas = viewerExamKelasIds(exam.kelas_ids, admin);
  const [students, flags, deviceRisk] = await Promise.all([
    listExamStudents(c.env.DB, exam.id, visibleKelas, scope !== null),
    flagsForExam(c.env.DB, exam.id),
    deviceRiskForExam(c.env.DB, exam.id),
  ]);
  // One batched expiry instead of a query per student (monitor polls every 15s).
  const freshStudents = await expireExamStudentSessions(
    c.env.DB,
    students,
    exam.id,
    now,
  );
  const monitor = buildMonitorRows(
    freshStudents,
    flags,
    deviceRisk,
    now,
    settings.heartbeat_sec,
  );
  const wantsEvents = Boolean(query.cursor) || Boolean(query.since);
  const events = wantsEvents
    ? await listEvents(c.env.DB, {
        ujianId: exam.id,
        after: after ?? undefined,
        since: after ? undefined : query.since,
        limit: 200,
        order: "asc",
        kelasScope: scope,
      })
    : [];
  const lastEvent = events.length > 0 ? events[events.length - 1] : null;
  const nextCursor = lastEvent
    ? encodeCursor({ ts: lastEvent.ts, id: lastEvent.id })
    : // No new events: keep the previous cursor so the next poll does not
      // replay or skip anything.
      (query.cursor ?? null);
  const data: MonitorData = {
    ujian: exam,
    ringkasan: monitor.ringkasan,
    siswa: monitor.siswa,
    events,
    // Reuse the settings already loaded above: the monitor must show the real
    // limits instead of a hardcoded "3".
    batas: {
      max_exit_forced: settings.max_exit_forced,
      max_backup_token_per_sesi: settings.max_backup_token_per_sesi,
    },
    next_cursor: nextCursor,
  };
  return ok(c, data);
});

monitorRoutes.get("/events", async (c) => {
  const query = parseQuery(c, eventsQuerySchema);
  const before = decodeCursor(query.before);
  if (query.before && !before) {
    throw new WorkerError("VALIDASI_GAGAL", "Cursor aktivitas tidak valid.", 400);
  }
  if (query.ujian_id) {
    const exam = await getUjianRow(c.env.DB, query.ujian_id);
    if (!exam) {
      throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
    }
    assertExamView(c, exam);
  }
  const events = await listEvents(c.env.DB, {
    ujianId: query.ujian_id,
    siswaId: query.siswa_id,
    type: query.type,
    since: query.since,
    from: query.from,
    until: query.until,
    before: before ?? undefined,
    limit: query.limit ?? 200,
    order: query.order ?? "desc",
    viewer: isOwner(c) ? undefined : { adminId: c.get("admin").id },
    kelasScope: viewerKelasIds(c.get("admin")),
  });
  return ok(c, events);
});

monitorRoutes.post("/backup-token", async (c) => {
  const body = await parseBody(c, backupTokenRequestSchema);
  const now = nowIso();
  const sesi = await getSesi(c.env.DB, body.sesi_id);
  if (!sesi) {
    throw new WorkerError("VALIDASI_GAGAL", "Sesi ujian tidak ditemukan.", 404);
  }
  const exam = await getUjianRow(c.env.DB, sesi.ujian_id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamView(c, exam);
  // A guru may only issue a backup token to a student of their assigned classes,
  // even on a multi-class exam (owner decision 8 Dec 2026).
  const siswa = await first<{ kelas_id: number }>(
    c.env.DB,
    "SELECT kelas_id FROM siswa WHERE id = ?",
    sesi.siswa_id,
  );
  if (!siswa) {
    throw new WorkerError("VALIDASI_GAGAL", "Siswa tidak ditemukan.", 404);
  }
  assertViewerSiswaKelas(c.get("admin"), siswa.kelas_id);
  const fresh = await expireSesiIfNeeded(c.env.DB, sesi, now);
  if (!isActiveSesiStatus(fresh.status)) {
    throw new WorkerError("VALIDASI_GAGAL", "Sesi ujian sudah berakhir.", 409);
  }
  const settings = await loadSettings(c.env.DB);
  const issued = await first<{ n: number }>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM token_cadangan WHERE sesi_id = ?",
    sesi.id,
  );
  if ((issued?.n ?? 0) >= settings.max_backup_token_per_sesi) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      `Token cadangan untuk sesi ini sudah mencapai batas ${settings.max_backup_token_per_sesi}.`,
      409,
    );
  }
  const created = await createBackupToken(c.env.TOKEN_PEPPER);
  // Enforce the limit inside the INSERT itself. The old count -> insert ->
  // recount -> compensating DELETE let two parallel clicks both come back 409
  // even though one token still fitted. This single conditional INSERT is
  // atomic in D1, so exactly the tokens that fit are stored and nothing needs
  // to be undone afterwards.
  const inserted = await c.env.DB.prepare(
    `INSERT INTO token_cadangan (sesi_id, token_hmac, issued_by, used_at, created_at)
     SELECT ?, ?, ?, NULL, ?
     WHERE (SELECT COUNT(*) FROM token_cadangan WHERE sesi_id = ?) < ?`,
  )
    .bind(
      sesi.id,
      created.tokenHmac,
      c.get("admin").id,
      now,
      sesi.id,
      settings.max_backup_token_per_sesi,
    )
    .run();
  if ((inserted.meta.changes ?? 0) === 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      `Token cadangan untuk sesi ini sudah mencapai batas ${settings.max_backup_token_per_sesi}.`,
      409,
    );
  }
  const backupId = Number(inserted.meta.last_row_id);
  await writeEvent(c.env.DB, {
    sesi_id: sesi.id,
    siswa_id: sesi.siswa_id,
    ujian_id: sesi.ujian_id,
    type: "BACKUP_DITERBITKAN",
    ts: now,
    detail: { backup_token_id: backupId, issued_by: c.get("admin").id },
  });
  const data: BackupTokenData = {
    backup_token_id: backupId,
    sesi_id: sesi.id,
    token: created.token,
    created_at: now,
  };
  return ok(c, data, 201);
});

monitorRoutes.post("/extra-time", async (c) => {
  const body = await parseBody(c, extraTimeSchema);
  const now = nowIso();
  const row = await getSesi(c.env.DB, body.sesi_id);
  if (!row) {
    throw new WorkerError("VALIDASI_GAGAL", "Sesi ujian tidak ditemukan.", 404);
  }
  const exam = await getUjianRow(c.env.DB, row.ujian_id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamView(c, exam);
  // Student-level actions stay inside the guru's assigned classes (owner
  // decision 8 Dec 2026); the owner is not scoped.
  const siswa = await first<{ kelas_id: number }>(
    c.env.DB,
    "SELECT kelas_id FROM siswa WHERE id = ?",
    row.siswa_id,
  );
  if (!siswa) {
    throw new WorkerError("VALIDASI_GAGAL", "Siswa tidak ditemukan.", 404);
  }
  assertViewerSiswaKelas(c.get("admin"), siswa.kelas_id);
  const fresh = await expireSesiIfNeeded(c.env.DB, row, now);
  if (!isActiveSesiStatus(fresh.status)) {
    throw new WorkerError("VALIDASI_GAGAL", "Sesi ujian sudah berakhir.", 409);
  }
  if (fresh.extra_time_sec > 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Waktu tambahan hanya bisa diberikan satu kali per sesi.",
      409,
    );
  }
  const addedSeconds = body.menit * 60;
  const endsAt = addSecondsIso(fresh.ends_at, addedSeconds);
  // Compare-and-swap: two teachers clicking at the same time must not both pass
  // the "only once per session" check above, and a session that finished between
  // the read and this write must never be resurrected by a deadline change.
  const update = await c.env.DB.prepare(
    `UPDATE sesi_ujian SET ends_at = ?, extra_time_sec = extra_time_sec + ?
     WHERE id = ? AND extra_time_sec = 0
       AND status IN ('BERJALAN','TERPUTUS','TERKUNCI')`,
  )
    .bind(endsAt, addedSeconds, fresh.id)
    .run();
  if ((update.meta.changes ?? 0) === 0) {
    // The CAS can fail for two very different reasons; report the real one.
    const latest = await getSesi(c.env.DB, fresh.id);
    if (latest && latest.extra_time_sec > 0) {
      throw new WorkerError(
        "VALIDASI_GAGAL",
        "Waktu tambahan hanya bisa diberikan satu kali per sesi.",
        409,
      );
    }
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Sesi ujian sudah berakhir, waktu tambahan tidak bisa diberikan.",
      409,
    );
  }
  await writeEvent(c.env.DB, {
    sesi_id: fresh.id,
    siswa_id: fresh.siswa_id,
    ujian_id: fresh.ujian_id,
    type: "EXTRA_TIME_DIBERIKAN",
    ts: now,
    detail: { menit: body.menit, oleh_admin: c.get("admin").id },
  });
  const data: ExtraTimeData = {
    sesi_id: fresh.id,
    ends_at: endsAt,
    extra_time_sec: fresh.extra_time_sec + addedSeconds,
  };
  return ok(c, data);
});
