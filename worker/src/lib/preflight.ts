import type { D1Database } from "@cloudflare/workers-types";
import { addSecondsIso } from "@ujianku/shared";
import { first } from "./db";

/**
 * How long a clean preflight result stays valid. The client normally runs the
 * check and claims within seconds; an hour covers a student who closes the app
 * or reconnects (login session lives up to 8 hours) while still forcing a
 * fresh device check on a later attempt.
 */
export const PREFLIGHT_PASS_TTL_SEC = 3600;

/**
 * Marks the student as having passed the device check at `now`. Keyed by
 * student only: the legacy A2/A3 clients do not send a device_fp to
 * `/app/preflight`, so binding the pass to a device would reject them.
 */
export async function recordPreflightPass(
  db: D1Database,
  siswaId: number,
  now: string,
): Promise<void> {
  const expiresAt = addSecondsIso(now, PREFLIGHT_PASS_TTL_SEC);
  await db
    .prepare(
      `INSERT INTO preflight_lulus (siswa_id, lolos_at, expires_at)
       VALUES (?, ?, ?)
       ON CONFLICT(siswa_id) DO UPDATE SET
         lolos_at = excluded.lolos_at,
         expires_at = excluded.expires_at`,
    )
    .bind(siswaId, now, expiresAt)
    .run();
}

/** Drops the pass so the next claim requires a new device check. */
export async function clearPreflightPass(db: D1Database, siswaId: number): Promise<void> {
  await db.prepare("DELETE FROM preflight_lulus WHERE siswa_id = ?").bind(siswaId).run();
}

/** True when the student holds a preflight pass that has not expired at `now`. */
export async function hasPreflightPass(
  db: D1Database,
  siswaId: number,
  now: string,
): Promise<boolean> {
  const row = await first<{ expires_at: string }>(
    db,
    "SELECT expires_at FROM preflight_lulus WHERE siswa_id = ?",
    siswaId,
  );
  return row !== null && Date.parse(row.expires_at) > Date.parse(now);
}
