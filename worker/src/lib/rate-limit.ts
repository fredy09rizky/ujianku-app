import type { Context } from "hono";
import type { D1Database } from "@cloudflare/workers-types";
import {
  RATE_LIMIT_CLAIM_IP_MAX_FAILURES,
  RATE_LIMIT_MAX_FAILURES,
  RATE_LIMIT_WINDOW_SEC,
} from "@ujianku/shared";
import type { AppEnv } from "../env";
import { first } from "./db";
import { WorkerError } from "./errors";
import { ipHash } from "./crypto";

export type AttemptKind = "LOGIN" | "CLAIM";

/**
 * Separates the admin login bucket from the student login bucket. Both are
 * `kind='LOGIN'` in `attempt_log` for schema compatibility, but hashing a scope
 * prefix into `ip_hash` keeps five students' typos from locking the teacher out
 * (and vice versa) when the whole school shares one NAT IP.
 */
export type AttemptScope = "siswa" | "admin";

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
  scope: AttemptScope = "siswa",
): Promise<string> {
  const hash = await ipHash(`${scope}:${ip}`, secret);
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

export interface ClaimAttemptBucket {
  /** Counter for this device+student (5 failures / 10 minutes). */
  subjectHash: string;
  /** Coarser counter for the whole device/IP (30 failures / 10 minutes). */
  ipBucketHash: string;
}

/**
 * CLAIM/unlock limit (owner decision 13 Dec 2026). A shared school NAT made the
 * old per-IP bucket block an entire class after five typos from five students,
 * so failures are now counted per device+student, with a wide per-IP cap that
 * still makes brute-forcing a token bucket pointless.
 */
export async function assertClaimAllowed(
  db: D1Database,
  secret: string,
  ip: string,
  siswaId: number,
): Promise<ClaimAttemptBucket> {
  const subjectHash = await ipHash(`siswa:${ip}:claim:${siswaId}`, secret);
  const ipBucketHash = await ipHash(`claimip:${ip}`, secret);
  assertBurstNotExceeded(`${subjectHash}:CLAIM`);
  const since = new Date(Date.now() - RATE_LIMIT_WINDOW_SEC * 1000).toISOString();
  const row = await first<{ subject: number | null; ip: number | null }>(
    db,
    `SELECT
       SUM(CASE WHEN ip_hash = ? THEN 1 ELSE 0 END) AS subject,
       SUM(CASE WHEN ip_hash = ? THEN 1 ELSE 0 END) AS ip
     FROM attempt_log
     WHERE ip_hash IN (?, ?) AND ts >= ? AND kind = 'CLAIM'`,
    subjectHash,
    ipBucketHash,
    subjectHash,
    ipBucketHash,
    since,
  );
  if (
    (row?.subject ?? 0) >= RATE_LIMIT_MAX_FAILURES ||
    (row?.ip ?? 0) >= RATE_LIMIT_CLAIM_IP_MAX_FAILURES
  ) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
  return { subjectHash, ipBucketHash };
}

/** Records one failed CLAIM/unlock in both buckets (2 small rows, failures only). */
export async function recordClaimFailure(
  db: D1Database,
  bucket: ClaimAttemptBucket,
  hint: string,
  ts: string,
): Promise<void> {
  await db.batch([
    db
      .prepare("INSERT INTO attempt_log (ip_hash, username_or_token_hint, kind, ts) VALUES (?, ?, 'CLAIM', ?)")
      .bind(bucket.subjectHash, hint, ts),
    db
      .prepare("INSERT INTO attempt_log (ip_hash, username_or_token_hint, kind, ts) VALUES (?, ?, 'CLAIM', ?)")
      .bind(bucket.ipBucketHash, hint, ts),
  ]);
  noteBurstFailure(`${bucket.subjectHash}:CLAIM`);
}

export function maskHint(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 2) {
    return "***";
  }
  return `${trimmed.slice(0, 2)}***`;
}

/**
 * Cheap per-isolate guard for write-heavy app endpoints (audit N2 + BE-01).
 *
 * A normal session calls heartbeat/event about once per 90 seconds and flushes
 * at most 50 queued events per request, so the caps below are far above real
 * usage. The same guard is used for `/app/preflight`, `/app/exam/resume` and
 * successful logins because those also write to D1 without a failure counter:
 * a modified client could otherwise exhaust the 100k rows-written/day quota
 * with repeated clean requests.
 *
 * This is a mitigation, not a distributed limiter: Workers isolates are
 * ephemeral and a client may reach another isolate. It still multiplies the
 * cost of abuse by an order of magnitude.
 */
const APP_WINDOW_MS = 60_000;
const APP_MAX_REQUESTS = 8;
const APP_MAX_EVENTS = 100;
const appTraffic = new Map<string, { requests: number[]; events: number[] }>();

export function appTrafficAllowed(key: string, eventCount: number): boolean {
  const now = Date.now();
  const entry = appTraffic.get(key) ?? { requests: [], events: [] };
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
  appTraffic.set(key, entry);
  if (appTraffic.size > 5000) {
    for (const [mapKey, value] of appTraffic) {
      if (
        value.requests.every((timestamp) => now - timestamp >= APP_WINDOW_MS) &&
        value.events.every((timestamp) => now - timestamp >= APP_WINDOW_MS)
      ) {
        appTraffic.delete(mapKey);
      }
    }
  }
  return allowed;
}
