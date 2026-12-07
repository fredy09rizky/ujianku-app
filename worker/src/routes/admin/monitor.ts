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
import { allRows, first, type DbValue } from "../../lib/db";
import { writeEvent } from "../../lib/audit";
import { WorkerError } from "../../lib/errors";
import { getUjianAdmin, getUjianRow, examScopeSql, type ExamViewer } from "../../lib/exams";
import { buildMonitorRows, expireExamStudentSessions, flagsForExam, listExamStudents } from "../../lib/monitor";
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
  after?: EventCursor;
  before?: EventCursor;
  limit: number;
  order: "asc" | "desc";
  /** Guru scope: only events that belong to exams they may see. */
  viewer?: ExamViewer;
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
    conditions.push(`e.ujian_id IN (SELECT u.id FROM ujian u WHERE ${scope.sql})`);
    params.push(...scope.params);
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
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const order = filter.order === "asc" ? "ASC" : "DESC";
  return allRows<EventRow>(
    db,
    `SELECT e.id, e.sesi_id, e.siswa_id, e.ujian_id, e.ts, e.type, e.detail,
            s.nama_display AS siswa_nama, k.nama AS kelas_nama
     FROM event_log e
     LEFT JOIN siswa s ON s.id = e.siswa_id
     LEFT JOIN kelas k ON k.id = s.kelas_id
     ${where}
     ORDER BY e.ts ${order}, e.id ${order}
     LIMIT ?`,
    ...params,
    filter.limit,
  );
}

monitorRoutes.get("/monitor", async (c) => {
  const query = parseQuery(c, monitorQuerySchema);
  const exam = await getUjianAdmin(c.env.DB, query.ujian_id);
  if (!exam) {
    throw new WorkerError("VALIDASI_GAGAL", "Ujian tidak ditemukan.", 404);
  }
  assertExamView(c, exam);
  const now = nowIso();
  const settings = await loadSettings(c.env.DB);
  const [students, flags] = await Promise.all([
    listExamStudents(c.env.DB, exam.id, exam.kelas_ids),
    flagsForExam(c.env.DB, exam.id),
  ]);
  // One batched expiry instead of a query per student (monitor polls every 15s).
  const freshStudents = await expireExamStudentSessions(
    c.env.DB,
    students,
    exam.id,
    now,
  );
  const monitor = buildMonitorRows(freshStudents, flags, now, settings.heartbeat_sec);
  const after = decodeCursor(query.cursor);
  if (query.cursor && !after) {
    // A malformed cursor used to be ignored, which made listEvents return the
    // first 200 events from the beginning and replay old red-flag toasts.
    throw new WorkerError("VALIDASI_GAGAL", "Cursor monitor tidak valid.", 400);
  }
  const wantsEvents = Boolean(query.cursor) || Boolean(query.since);
  const events = wantsEvents
    ? await listEvents(c.env.DB, {
        ujianId: exam.id,
        after: after ?? undefined,
        since: after ? undefined : query.since,
        limit: 200,
        order: "asc",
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
    before: before ?? undefined,
    limit: query.limit ?? 200,
    order: query.order ?? "desc",
    viewer: isOwner(c) ? undefined : { adminId: c.get("admin").id },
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
  if (!isActiveSesiStatus(sesi.status)) {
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
  const inserted = await c.env.DB.prepare(
    "INSERT INTO token_cadangan (sesi_id, token_hmac, issued_by, used_at, created_at) VALUES (?, ?, ?, NULL, ?)",
  )
    .bind(sesi.id, created.tokenHmac, c.get("admin").id, now)
    .run();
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
  // the "only once per session" check above.
  const update = await c.env.DB.prepare(
    "UPDATE sesi_ujian SET ends_at = ?, extra_time_sec = extra_time_sec + ? WHERE id = ? AND extra_time_sec = 0",
  )
    .bind(endsAt, addedSeconds, fresh.id)
    .run();
  if ((update.meta.changes ?? 0) === 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Waktu tambahan hanya bisa diberikan satu kali per sesi.",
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
