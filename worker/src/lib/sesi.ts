import type { D1Database } from "@cloudflare/workers-types";
import type {
  EffectiveSesiStatus,
  FinishMode,
  SesiStatus,
} from "@ujianku/shared";
import { writeEvent, writeEvents, type AuditEvent } from "./audit";
import { bindMarks, first } from "./db";

export interface SesiRow {
  id: string;
  token_id: number;
  siswa_id: number;
  ujian_id: number;
  device_fp: string;
  started_at: string;
  ends_at: string;
  status: SesiStatus;
  exit_forced_count: number;
  extra_time_sec: number;
  last_beat_at: string | null;
  finished_at: string | null;
  finish_mode: FinishMode | null;
  submitted_detected: number;
  created_at: string;
}

const ACTIVE_STATUSES: SesiStatus[] = ["BERJALAN", "TERPUTUS", "TERKUNCI"];

export function isActiveSesiStatus(status: SesiStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}

export async function getSesi(db: D1Database, sesiId: string): Promise<SesiRow | null> {
  return first<SesiRow>(db, "SELECT * FROM sesi_ujian WHERE id = ?", sesiId);
}

/**
 * True when the student is inside an exam that has not finished yet. Guru/owner
 * actions that would break the exam (rename, reset password, deactivate, delete)
 * are refused while this is true (owner policy, 7 Dec 2026).
 */
export async function hasActiveSesiForSiswa(db: D1Database, siswaId: number): Promise<boolean> {
  const row = await first<{ id: string }>(
    db,
    `SELECT id FROM sesi_ujian
     WHERE siswa_id = ? AND status IN ('BERJALAN','TERPUTUS','TERKUNCI')
     LIMIT 1`,
    siswaId,
  );
  return row !== null;
}

export function remainingSeconds(row: SesiRow, now: string): number {
  // Floor, never round up: a student must not see one extra second that the
  // server will not grant (the server's own decisions do not use this value).
  const diff = Math.floor((Date.parse(row.ends_at) - Date.parse(now)) / 1000);
  return diff > 0 ? diff : 0;
}

export function derivedStatus(
  row: SesiRow,
  now: string,
  heartbeatSec: number,
): EffectiveSesiStatus {
  if (!isActiveSesiStatus(row.status)) {
    return row.status;
  }
  if (Date.parse(row.ends_at) <= Date.parse(now)) {
    return row.submitted_detected === 1 ? "SELESAI" : "WAKTU_HABIS";
  }
  if (
    row.status === "BERJALAN" &&
    row.last_beat_at &&
    Date.parse(now) - Date.parse(row.last_beat_at) > heartbeatSec * 3 * 1000
  ) {
    return "TERPUTUS";
  }
  return row.status;
}

/**
 * Decides how a session that ran out of time is recorded.
 *
 * A student who was locked out (3 forced exits) never finished voluntarily, so
 * recording them as plain "EXPIRED"/"WAKTU_HABIS" hides why. DECISIONS
 * 2026-11-30 chose to keep that distinction: finish_mode LOCKED.
 */
function expiryOutcome(row: SesiRow): {
  status: SesiStatus;
  finishMode: FinishMode;
  eventType: "SELESAI_AUTO" | "WAKTU_HABIS";
} {
  if (row.status === "TERKUNCI") {
    return { status: "WAKTU_HABIS", finishMode: "LOCKED", eventType: "WAKTU_HABIS" };
  }
  if (row.submitted_detected === 1) {
    return { status: "SELESAI", finishMode: "AUTO", eventType: "SELESAI_AUTO" };
  }
  return { status: "WAKTU_HABIS", finishMode: "EXPIRED", eventType: "WAKTU_HABIS" };
}

export async function expireSesiIfNeeded(
  db: D1Database,
  row: SesiRow,
  now: string,
): Promise<SesiRow> {
  if (!isActiveSesiStatus(row.status)) {
    return row;
  }
  if (Date.parse(row.ends_at) > Date.parse(now)) {
    return row;
  }
  const outcome = expiryOutcome(row);
  // Compare-and-swap against the exact row this outcome was derived from: a
  // parallel heartbeat/finish/monitor may have changed status, extended ends_at
  // (extra time), or recorded a submitted answer. In that case leave the row
  // alone and return the fresh state instead of overwriting the real outcome.
  const updated = await db
    .prepare(
      `UPDATE sesi_ujian SET status = ?, finished_at = ?, finish_mode = ?
       WHERE id = ? AND status = ? AND submitted_detected = ? AND ends_at <= ?`,
    )
    .bind(
      outcome.status,
      now,
      outcome.finishMode,
      row.id,
      row.status,
      row.submitted_detected,
      now,
    )
    .run();
  if ((updated.meta.changes ?? 0) === 0) {
    return (await getSesi(db, row.id)) ?? row;
  }
  await writeEvent(db, {
    sesi_id: row.id,
    siswa_id: row.siswa_id,
    ujian_id: row.ujian_id,
    type: outcome.eventType,
    ts: now,
    detail: { finish_mode: outcome.finishMode },
  });
  return {
    ...row,
    status: outcome.status,
    finished_at: now,
    finish_mode: outcome.finishMode,
  };
}

/**
 * Locks a running session with a compare-and-swap and writes the TERKUNCI audit
 * event exactly once (only the caller that performed the transition writes it).
 *
 * A concurrent finish/expiry wins the race instead of being overwritten: the
 * UPDATE only matches the two running statuses. Returns true when this call
 * actually locked the session.
 */
export async function lockSesiIfActive(
  db: D1Database,
  row: SesiRow,
  now: string,
  detail: Record<string, unknown> | null = null,
): Promise<boolean> {
  const updated = await db
    .prepare(
      "UPDATE sesi_ujian SET status = 'TERKUNCI' WHERE id = ? AND status IN ('BERJALAN', 'TERPUTUS')",
    )
    .bind(row.id)
    .run();
  if ((updated.meta.changes ?? 0) === 0) {
    return false;
  }
  await writeEvent(db, {
    sesi_id: row.id,
    siswa_id: row.siswa_id,
    ujian_id: row.ujian_id,
    type: "TERKUNCI",
    ts: now,
    detail,
  });
  return true;
}

/**
 * Expires every session in `rows` whose `ends_at` has already passed, using ONE
 * UPDATE and ONE batch of audit events instead of a query per student.
 * Returns the rows with their updated status fields applied.
 *
 * Used by the teacher monitor, which runs every 15 seconds: the per-row variant
 * would cost a classroom-sized number of sequential D1 round trips per poll.
 */
export async function expireSesiBatch(
  db: D1Database,
  rows: SesiRow[],
  now: string,
): Promise<SesiRow[]> {
  const expired = rows.filter(
    (row) => isActiveSesiStatus(row.status) && Date.parse(row.ends_at) <= Date.parse(now),
  );
  if (expired.length === 0) {
    return rows;
  }
  const locked = expired.filter((row) => row.status === "TERKUNCI");
  const finished = expired.filter(
    (row) => row.status !== "TERKUNCI" && row.submitted_detected === 1,
  );
  const timedOut = expired.filter(
    (row) => row.status !== "TERKUNCI" && row.submitted_detected !== 1,
  );

  // D1 allows at most 100 bound parameters per statement on the free plan, so a
  // "WHERE id IN (...)" update must be split. A single exam can easily have more
  // than 100 students, and all of their sessions expire at the same second.
  const ID_CHUNK = 90;
  const chunkIds = (ids: string[]): string[][] => {
    const chunks: string[][] = [];
    for (let index = 0; index < ids.length; index += ID_CHUNK) {
      chunks.push(ids.slice(index, index + ID_CHUNK));
    }
    return chunks;
  };

  const statements: D1PreparedStatement[] = [];
  for (const ids of chunkIds(finished.map((row) => row.id))) {
    statements.push(
      db
        .prepare(
          `UPDATE sesi_ujian SET status = 'SELESAI', finished_at = ?, finish_mode = 'AUTO'
           WHERE id IN (${bindMarks(ids.length)}) AND status IN ('BERJALAN', 'TERPUTUS')
             AND submitted_detected = 1 AND ends_at <= ?
           RETURNING id`,
        )
        .bind(now, ...ids, now),
    );
  }
  for (const ids of chunkIds(timedOut.map((row) => row.id))) {
    statements.push(
      db
        .prepare(
          `UPDATE sesi_ujian SET status = 'WAKTU_HABIS', finished_at = ?, finish_mode = 'EXPIRED'
           WHERE id IN (${bindMarks(ids.length)}) AND status IN ('BERJALAN', 'TERPUTUS')
             AND submitted_detected = 0 AND ends_at <= ?
           RETURNING id`,
        )
        .bind(now, ...ids, now),
    );
  }
  for (const ids of chunkIds(locked.map((row) => row.id))) {
    // Locked-out students keep their own finish_mode so the berita acara shows
    // why the exam ended (DECISIONS 2026-11-30).
    statements.push(
      db
        .prepare(
          `UPDATE sesi_ujian SET status = 'WAKTU_HABIS', finished_at = ?, finish_mode = 'LOCKED'
           WHERE id IN (${bindMarks(ids.length)}) AND status = 'TERKUNCI' AND ends_at <= ?
           RETURNING id`,
        )
        .bind(now, ...ids, now),
    );
  }
  // Each UPDATE's predicates match the fields used to classify that group
  // (status, submitted_detected, expired deadline), so a concurrent finish,
  // lock, unlock, or extra-time grant is never overwritten. RETURNING tells us
  // which rows actually changed, so each transition is audited exactly once.
  const changedIds = new Set<string>();
  if (statements.length > 0) {
    const results = await db.batch(statements);
    for (const result of results) {
      for (const row of (result.results ?? []) as Array<{ id: string }>) {
        changedIds.add(row.id);
      }
    }
  }

  const changedRows = expired.filter((row) => changedIds.has(row.id));
  const events: AuditEvent[] = changedRows.map((row) => {
    const outcome = expiryOutcome(row);
    return {
      sesi_id: row.id,
      siswa_id: row.siswa_id,
      ujian_id: row.ujian_id,
      type: outcome.eventType,
      ts: now,
      detail: { finish_mode: outcome.finishMode },
    };
  });
  for (let offset = 0; offset < events.length; offset += 50) {
    await writeEvents(db, events.slice(offset, offset + 50));
  }

  const updated = new Map<string, SesiRow>();
  for (const row of changedRows) {
    const outcome = expiryOutcome(row);
    updated.set(row.id, {
      ...row,
      status: outcome.status,
      finished_at: now,
      finish_mode: outcome.finishMode,
    });
  }
  return rows.map((row) => updated.get(row.id) ?? row);
}
