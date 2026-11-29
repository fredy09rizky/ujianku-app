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
import { getUjianAdmin } from "../../lib/exams";
import { buildMonitorRows, flagsForExam, listExamStudents } from "../../lib/monitor";
import {
  isActiveSesiStatus,
  expireSesiIfNeeded,
  getSesi,
} from "../../lib/sesi";import { loadSettings } from "../../lib/settings";
import { createBackupToken } from "../../lib/tokens";
import { ok } from "../../lib/response";
import { parseBody, parseQuery } from "../../lib/validate";

export const monitorRoutes = new Hono<AppEnv>();

interface EventFilter {
  ujianId?: number;
  siswaId?: number;
  type?: string;
  since?: string;
  limit: number;
  order: "asc" | "desc";
}

async function listEvents(db: D1Database, filter: EventFilter): Promise<EventRow[]> {
  const conditions: string[] = [];
  const params: DbValue[] = [];
  if (filter.ujianId) {
    conditions.push("e.ujian_id = ?");
    params.push(filter.ujianId);
  }
  if (filter.siswaId) {
    conditions.push("e.siswa_id = ?");
    params.push(filter.siswaId);
  }
  if (filter.type) {
    conditions.push("e.type = ?");
    params.push(filter.type);
  }
  if (filter.since) {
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
  const now = nowIso();
  const settings = await loadSettings(c.env.DB);
  const [students, flags] = await Promise.all([
    listExamStudents(c.env.DB, exam.id, exam.kelas_ids),
    flagsForExam(c.env.DB, exam.id),
  ]);
  for (const row of students) {
    if (
      row.sesi_id &&
      row.status &&
      row.started_at &&
      row.ends_at &&
      isActiveSesiStatus(row.status) &&
      Date.parse(row.ends_at) <= Date.parse(now)
    ) {
      const fresh = await expireSesiIfNeeded(
        c.env.DB,
        {
          id: row.sesi_id,
          token_id: 0,
          siswa_id: row.siswa_id,
          ujian_id: exam.id,
          device_fp: "",
          started_at: row.started_at,
          ends_at: row.ends_at,
          status: row.status,
          exit_forced_count: row.exit_forced_count,
          extra_time_sec: row.extra_time_sec,
          last_beat_at: row.last_beat_at,
          finished_at: row.finished_at,
          finish_mode: row.finish_mode,
          submitted_detected: row.submitted_detected,
          created_at: row.started_at,
        },
        now,
      );
      row.status = fresh.status;
      row.finished_at = fresh.finished_at;
      row.finish_mode = fresh.finish_mode;
    }
  }
  const monitor = buildMonitorRows(students, flags, now, settings.heartbeat_sec);
  const events = query.since
    ? await listEvents(c.env.DB, {
        ujianId: exam.id,
        since: query.since,
        limit: 200,
        order: "asc",
      })
    : [];
  const data: MonitorData = {
    ujian: exam,
    ringkasan: monitor.ringkasan,
    siswa: monitor.siswa,
    events,
  };
  return ok(c, data);
});

monitorRoutes.get("/events", async (c) => {
  const query = parseQuery(c, eventsQuerySchema);
  const events = await listEvents(c.env.DB, {
    ujianId: query.ujian_id,
    siswaId: query.siswa_id,
    type: query.type,
    since: query.since,
    limit: query.limit ?? 200,
    order: query.order ?? "desc",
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
  await c.env.DB.prepare(
    "UPDATE sesi_ujian SET ends_at = ?, extra_time_sec = extra_time_sec + ? WHERE id = ?",
  )
    .bind(endsAt, addedSeconds, fresh.id)
    .run();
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
