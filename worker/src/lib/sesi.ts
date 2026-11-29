import type { D1Database } from "@cloudflare/workers-types";
import type {
  EffectiveSesiStatus,
  FinishMode,
  SesiStatus,
} from "@ujianku/shared";
import { writeEvent } from "./audit";
import { first } from "./db";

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

export function remainingSeconds(row: SesiRow, now: string): number {
  const diff = Math.round((Date.parse(row.ends_at) - Date.parse(now)) / 1000);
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
  const finishedByAuto = row.submitted_detected === 1;
  const status: SesiStatus = finishedByAuto ? "SELESAI" : "WAKTU_HABIS";
  const finishMode: FinishMode = finishedByAuto ? "AUTO" : "EXPIRED";
  await db
    .prepare("UPDATE sesi_ujian SET status = ?, finished_at = ?, finish_mode = ? WHERE id = ?")
    .bind(status, now, finishMode, row.id)
    .run();
  await writeEvent(db, {
    sesi_id: row.id,
    siswa_id: row.siswa_id,
    ujian_id: row.ujian_id,
    type: finishedByAuto ? "SELESAI_AUTO" : "WAKTU_HABIS",
    ts: now,
    detail: { finish_mode: finishMode },
  });
  return {
    ...row,
    status,
    finished_at: now,
    finish_mode: finishMode,
  };
}
