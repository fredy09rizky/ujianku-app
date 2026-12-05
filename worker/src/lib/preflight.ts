import type { D1Database } from "@cloudflare/workers-types";
import { addSecondsIso } from "@ujianku/shared";
import { first } from "./db";

/**
 * How long a clean preflight result stays valid. The client normally runs the
 * check and claims within seconds; ten minutes covers a student who reconnects
 * or reopens the app (login session lives up to 8 hours) while still forcing a
 * fresh device check on a later attempt (owner policy, 5 Des 2026).
 */
export const PREFLIGHT_PASS_TTL_SEC = 600;

interface PreflightPassRow {
  expires_at: string;
  device_fp: string | null;
  consumed_at: string | null;
}

/**
 * Marks the student as having passed the device check at `now`.
 *
 * `deviceFp` is nullable because the legacy A2/A3 clients do not send a
 * fingerprint to `/app/preflight`; a null-bound pass still matches any device,
 * while a reported fingerprint binds the pass to that device. Writing a pass
 * also resets `consumed_at`: a student who reruns the check after a failed claim
 * gets a fresh, usable pass.
 */
export async function recordPreflightPass(
  db: D1Database,
  siswaId: number,
  deviceFp: string | null,
  now: string,
): Promise<void> {
  const expiresAt = addSecondsIso(now, PREFLIGHT_PASS_TTL_SEC);
  await db
    .prepare(
      `INSERT INTO preflight_lulus (siswa_id, lolos_at, expires_at, device_fp, consumed_at)
       VALUES (?, ?, ?, ?, NULL)
       ON CONFLICT(siswa_id) DO UPDATE SET
         lolos_at = excluded.lolos_at,
         expires_at = excluded.expires_at,
         device_fp = excluded.device_fp,
         consumed_at = NULL`,
    )
    .bind(siswaId, now, expiresAt, deviceFp)
    .run();
}

/** Drops the pass so the next claim requires a new device check. */
export async function clearPreflightPass(db: D1Database, siswaId: number): Promise<void> {
  await db.prepare("DELETE FROM preflight_lulus WHERE siswa_id = ?").bind(siswaId).run();
}

/**
 * True when the student holds an unused, unexpired pass that matches the device
 * (a pass stored without a fingerprint matches any device).
 */
export async function hasPreflightPass(
  db: D1Database,
  siswaId: number,
  deviceFp: string | null,
  now: string,
): Promise<boolean> {
  const row = await first<PreflightPassRow>(
    db,
    "SELECT expires_at, device_fp, consumed_at FROM preflight_lulus WHERE siswa_id = ?",
    siswaId,
  );
  if (!row || row.consumed_at !== null) {
    return false;
  }
  if (Date.parse(row.expires_at) <= Date.parse(now)) {
    return false;
  }
  return row.device_fp === null || row.device_fp === deviceFp;
}

/**
 * Consumes the pass with a compare-and-swap so two parallel claims cannot both
 * use the same pass. Returns false when the pass is missing, expired, already
 * consumed, or bound to a different device.
 */
export async function consumePreflightPass(
  db: D1Database,
  siswaId: number,
  deviceFp: string | null,
  now: string,
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE preflight_lulus SET consumed_at = ?
       WHERE siswa_id = ?
         AND consumed_at IS NULL
         AND expires_at > ?
         AND (device_fp IS NULL OR device_fp = ?)`,
    )
    .bind(now, siswaId, now, deviceFp)
    .run();
  return (result.meta.changes ?? 0) > 0;
}
