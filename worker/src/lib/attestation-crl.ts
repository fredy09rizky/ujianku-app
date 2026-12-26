import type { Env } from "../env";
import { first } from "./db";

/**
 * Google certificate revocation list (CRL) for Android key attestation.
 *
 * Fetching the JSON during a student request would be slow and could break an
 * exam when Google is unreachable, so a 6-hour Cron Trigger stores only the
 * revoked/suspended serial numbers in D1 and requests read that compact list
 * through an isolate cache. If the list has never been fetched, the check is
 * skipped (fail-open) and the operator sees a warning; the weekly/6-hour cron
 * fills it without user traffic.
 */
export const CRL_URL = "https://android.googleapis.com/attestation/status";
export const CRL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CRL_BYTES = 2_000_000;

let cache: { loadedAt: number; serials: ReadonlySet<string> } | null = null;
let loadWarningLogged = false;

/**
 * Extracts revoked/suspended serial numbers from a CRL document. Serial keys are
 * lowercase hex without leading zeros per Google's schema; anything else is
 * ignored instead of trusted.
 */
export function parseRevokedSerials(document: unknown): string[] {
  if (typeof document !== "object" || document === null) {
    throw new Error("CRL bukan objek JSON");
  }
  const entries = (document as { entries?: unknown }).entries;
  if (typeof entries !== "object" || entries === null) {
    throw new Error("CRL tidak memuat entries");
  }
  const serials: string[] = [];
  for (const [rawSerial, value] of Object.entries(entries as Record<string, unknown>)) {
    const status =
      typeof value === "object" && value !== null
        ? (value as { status?: unknown }).status
        : undefined;
    if (status !== "REVOKED" && status !== "SUSPENDED") {
      continue;
    }
    const normalized = rawSerial.trim().toLowerCase().replace(/^0+/, "");
    if (!/^[a-f0-9]+$/.test(normalized)) {
      continue;
    }
    serials.push(normalized);
  }
  return Array.from(new Set(serials)).sort();
}

export interface CrlRefreshResult {
  jumlah: number;
  fetchedAt: string;
}

/**
 * Downloads the official CRL and replaces the stored compact list. A failed
 * fetch throws and keeps the last-known-good rows untouched.
 */
export async function refreshRevokedSerials(
  env: Env,
  nowMs = Date.now(),
): Promise<CrlRefreshResult> {
  const response = await fetch(CRL_URL, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`CRL Google HTTP ${response.status}`);
  }
  const text = await response.text();
  if (text.length > MAX_CRL_BYTES) {
    throw new Error("CRL Google terlalu besar");
  }
  const serials = parseRevokedSerials(JSON.parse(text) as unknown);
  const fetchedAt = new Date(nowMs).toISOString();
  await env.DB.prepare(
    `INSERT INTO attestation_crl (id, serials, jumlah, fetched_at)
     VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       serials = excluded.serials, jumlah = excluded.jumlah, fetched_at = excluded.fetched_at`,
  )
    .bind(serials.join("\n"), serials.length, fetchedAt)
    .run();
  cache = { loadedAt: nowMs, serials: new Set(serials) };
  return { jumlah: serials.length, fetchedAt };
}

/**
 * Returns the cached revoked serial set. Never throws: a missing list is treated
 * as empty (fail-open) so an exam never stops because of a CRL problem.
 */
export async function loadRevokedSerials(
  env: Env,
  nowMs = Date.now(),
): Promise<ReadonlySet<string>> {
  if (cache && nowMs - cache.loadedAt < CRL_CACHE_TTL_MS) {
    return cache.serials;
  }
  try {
    const row = await first<{ serials: string }>(
      env.DB,
      "SELECT serials FROM attestation_crl WHERE id = 1",
    );
    if (!row) {
      // The Cron has not populated the list yet. Stay fail-open, surface the
      // warning README promises, and do not cache "empty": the next claim/resume
      // may run after the Cron has filled the row.
      if (!loadWarningLogged) {
        loadWarningLogged = true;
        console.error(
          "CRL attestation belum tersedia; cek pencabutan dilewati sementara sampai Cron berikutnya",
        );
      }
      return cache?.serials ?? new Set<string>();
    }
    const serials = new Set((row?.serials ?? "").split("\n").filter(Boolean));
    cache = { loadedAt: nowMs, serials };
    return serials;
  } catch (error) {
    if (!loadWarningLogged) {
      loadWarningLogged = true;
      console.error(
        "CRL attestation tidak bisa dibaca; cek pencabutan dilewati sementara",
        error instanceof Error ? error.message : String(error),
      );
    }
    return cache?.serials ?? new Set<string>();
  }
}
