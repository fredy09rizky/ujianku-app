import type { Context } from "hono";
import type { D1Database } from "@cloudflare/workers-types";
import { RATE_LIMIT_MAX_FAILURES, RATE_LIMIT_WINDOW_SEC } from "@ujianku/shared";
import type { AppEnv } from "../env";
import { first } from "./db";
import { WorkerError } from "./errors";
import { ipHash } from "./crypto";

export type AttemptKind = "LOGIN" | "CLAIM";

const BURST_WINDOW_MS = 60_000;
const BURST_MAX_FAILURES = 10;
const burstBuckets = new Map<string, number[]>();

export function clientIp(c: Context<AppEnv>): string {
  const cfIp = c.req.header("CF-Connecting-IP");
  if (cfIp) {
    return cfIp;
  }
  const forwarded = c.req.header("X-Forwarded-For");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }
  return "unknown";
}

function recentBurstFailures(bucketKey: string): number[] {
  const now = Date.now();
  const recent = (burstBuckets.get(bucketKey) ?? []).filter(
    (timestamp) => now - timestamp < BURST_WINDOW_MS,
  );
  burstBuckets.set(bucketKey, recent);
  return recent;
}

function assertBurstNotExceeded(bucketKey: string): void {
  if (recentBurstFailures(bucketKey).length >= BURST_MAX_FAILURES) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
}

function noteBurstFailure(bucketKey: string): void {
  const recent = recentBurstFailures(bucketKey);
  recent.push(Date.now());
  burstBuckets.set(bucketKey, recent);
  if (burstBuckets.size > 5000) {
    const now = Date.now();
    for (const [key, values] of burstBuckets) {
      if (values.every((timestamp) => now - timestamp >= BURST_WINDOW_MS)) {
        burstBuckets.delete(key);
      }
    }
  }
}

export async function assertNotRateLimited(
  db: D1Database,
  secret: string,
  ip: string,
  kind: AttemptKind,
): Promise<string> {
  const hash = await ipHash(ip, secret);
  assertBurstNotExceeded(`${hash}:${kind}`);
  const since = new Date(Date.now() - RATE_LIMIT_WINDOW_SEC * 1000).toISOString();
  // Only failures of the same kind count, so a class full of typos on LOGIN
  // cannot lock out legitimate CLAIM attempts behind the same school NAT IP.
  const row = await first<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM attempt_log WHERE ip_hash = ? AND ts >= ? AND kind = ?",
    hash,
    since,
    kind,
  );
  if ((row?.n ?? 0) >= RATE_LIMIT_MAX_FAILURES) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
  return hash;
}

export async function recordFailure(
  db: D1Database,
  hash: string,
  kind: AttemptKind,
  hint: string,
  ts: string,
): Promise<void> {
  await db
    .prepare("INSERT INTO attempt_log (ip_hash, username_or_token_hint, kind, ts) VALUES (?, ?, ?, ?)")
    .bind(hash, hint, kind, ts)
    .run();
  noteBurstFailure(`${hash}:${kind}`);
}

export function maskHint(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 2) {
    return "***";
  }
  return `${trimmed.slice(0, 2)}***`;
}

/**
 * Cheap per-isolate guard for `/app/heartbeat` and `/app/event` (audit N2).
 *
 * A normal session calls these about once per 90 seconds and flushes at most
 * 50 queued events per request, so the caps below are far above real usage.
 * They stop a modified client from flooding D1 writes until the daily quota is
 * gone and every exam in the school fails with `KUOTA_HARIAN`.
 *
 * This is a mitigation, not a distributed limiter: Workers isolates are
 * ephemeral and a client may reach another isolate. It still multiplies the
 * cost of abuse by an order of magnitude, and it never rejects the request
 * itself — the caller answers with the normal payload and simply skips writes.
 */
const APP_WINDOW_MS = 60_000;
const APP_MAX_REQUESTS = 8;
const APP_MAX_EVENTS = 100;
const appTraffic = new Map<string, { requests: number[]; events: number[] }>();

export function appTrafficAllowed(sesiId: string, eventCount: number): boolean {
  const now = Date.now();
  const entry = appTraffic.get(sesiId) ?? { requests: [], events: [] };
  entry.requests = entry.requests.filter((timestamp) => now - timestamp < APP_WINDOW_MS);
  entry.events = entry.events.filter((timestamp) => now - timestamp < APP_WINDOW_MS);
  const allowed =
    entry.requests.length < APP_MAX_REQUESTS &&
    entry.events.length + eventCount <= APP_MAX_EVENTS;
  if (allowed) {
    entry.requests.push(now);
    for (let index = 0; index < eventCount; index += 1) {
      entry.events.push(now);
    }
  }
  appTraffic.set(sesiId, entry);
  if (appTraffic.size > 5000) {
    for (const [key, value] of appTraffic) {
      if (
        value.requests.every((timestamp) => now - timestamp >= APP_WINDOW_MS) &&
        value.events.every((timestamp) => now - timestamp >= APP_WINDOW_MS)
      ) {
        appTraffic.delete(key);
      }
    }
  }
  return allowed;
}
