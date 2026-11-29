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
