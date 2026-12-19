import type { Context } from "hono";
import type { D1Database } from "@cloudflare/workers-types";
import {
  LOGIN_ACCOUNT_MAX_FAILURES,
  LOGIN_IP_MAX_FAILURES,
  RATE_LIMIT_CLAIM_IP_MAX_FAILURES,
  RATE_LIMIT_MAX_FAILURES,
  RATE_LIMIT_WINDOW_SEC,
} from "@ujianku/shared";
import type { AppEnv } from "../env";
import { first } from "./db";
import { WorkerError } from "./errors";
import { ipHash } from "./crypto";

/**
 * Separates the admin login bucket from the student login bucket. Both are
 * `kind='LOGIN'` in `attempt_log` for schema compatibility, but every bucket
 * hash includes a scope prefix so admin and student counters never mix.
 */
export type LoginScope = "siswa" | "admin";

const BURST_WINDOW_MS = 60_000;
const BURST_MAX_FAILURES = 10;
const burstBuckets = new Map<string, number[]>();
/**
 * Hard daily cap for failed-login rows. Without it an unauthenticated attacker
 * could keep writing one row per guess for 24 hours and exhaust the free D1
 * write quota (100k rows/day) for every other endpoint (audit 19 Dec 2026, W-01).
 * Normal schools never reach this number; when it is hit, failures stop being
 * persisted and the per-isolate burst counter below still slows guessing down.
 */
const LOGIN_FAILURE_DAILY_BUDGET = 2_000;
/** The budget is re-read at most once a minute instead of on every failure. */
const BUDGET_CACHE_MS = 60_000;
let budgetCache: { checkedAt: number; available: boolean } | null = null;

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

async function countLoginFailures(db: D1Database, hashes: string[]): Promise<number[]> {
  const since = new Date(Date.now() - RATE_LIMIT_WINDOW_SEC * 1000).toISOString();
  const marks = hashes.map(() => "?").join(", ");
  const columns = hashes
    .map((_hash, index) => `SUM(CASE WHEN ip_hash = ? THEN 1 ELSE 0 END) AS c${index}`)
    .join(", ");
  const row = await first<Record<string, number | null>>(
    db,
    `SELECT ${columns} FROM attempt_log
     WHERE ip_hash IN (${marks}) AND ts >= ? AND kind = 'LOGIN'`,
    ...hashes,
    ...hashes,
    since,
  );
  return hashes.map((_hash, index) => Number(row?.[`c${index}`] ?? 0));
}

/**
 * Counts the three login-failure buckets in one read. A single row per failure
 * carries all three hashes (migration 0012), so the counters no longer cost
 * three writes each (audit 19 Dec 2026, W-01).
 */
async function countLoginFailureBuckets(
  db: D1Database,
  bucket: LoginAttemptBucket,
): Promise<{ subject: number; ip: number; account: number }> {
  const since = new Date(Date.now() - RATE_LIMIT_WINDOW_SEC * 1000).toISOString();
  const row = await first<{ subject: number | null; ip: number | null; account: number | null }>(
    db,
    `SELECT
       SUM(CASE WHEN subject_hash = ? THEN 1 ELSE 0 END) AS subject,
       SUM(CASE WHEN ip_hash = ? THEN 1 ELSE 0 END) AS ip,
       SUM(CASE WHEN account_hash = ? THEN 1 ELSE 0 END) AS account
     FROM login_fail
     WHERE ts >= ? AND (subject_hash = ? OR ip_hash = ? OR account_hash = ?)`,
    bucket.subjectHash,
    bucket.ipBucketHash,
    bucket.accountBucketHash,
    since,
    bucket.subjectHash,
    bucket.ipBucketHash,
    bucket.accountBucketHash,
  );
  return {
    subject: Number(row?.subject ?? 0),
    ip: Number(row?.ip ?? 0),
    account: Number(row?.account ?? 0),
  };
}

export interface LoginAttemptBucket {
  /** Five failures for this username from this IP within the window. */
  subjectHash: string;
  /** Wide per-IP cap so one NAT (a whole school) is not locked out by typos. */
  ipBucketHash: string;
  /** Wide per-username cap across IPs to blunt distributed guessing. */
  accountBucketHash: string;
}

/**
 * LOGIN limiter (owner decision 18 Dec 2026): the narrow bucket is
 * username+IP, with wide per-IP and per-username caps as the second layer.
 * There is deliberately no in-memory per-IP burst here: a shared school NAT
 * must never be locked by failures from unrelated accounts.
 */
export async function assertLoginAllowed(
  db: D1Database,
  secret: string,
  ip: string,
  scope: LoginScope,
  username: string,
): Promise<LoginAttemptBucket> {
  const normalized = username.trim().toLowerCase();
  const bucket: LoginAttemptBucket = {
    subjectHash: await ipHash(`login:${scope}:subject:${normalized}:${ip}`, secret),
    ipBucketHash: await ipHash(`login:${scope}:ip:${ip}`, secret),
    accountBucketHash: await ipHash(`login:${scope}:account:${normalized}`, secret),
  };
  const { subject, ip: ipCount, account } = await countLoginFailureBuckets(db, bucket);
  if (
    (subject ?? 0) >= RATE_LIMIT_MAX_FAILURES ||
    (ipCount ?? 0) >= LOGIN_IP_MAX_FAILURES ||
    (account ?? 0) >= LOGIN_ACCOUNT_MAX_FAILURES
  ) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
  return bucket;
}

async function loginFailureBudgetAvailable(db: D1Database): Promise<boolean> {
  const now = Date.now();
  if (budgetCache && now - budgetCache.checkedAt < BUDGET_CACHE_MS) {
    return budgetCache.available;
  }
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const row = await first<{ total: number | null }>(
    db,
    "SELECT COUNT(*) AS total FROM login_fail WHERE ts >= ?",
    since,
  );
  const available = Number(row?.total ?? 0) < LOGIN_FAILURE_DAILY_BUDGET;
  budgetCache = { checkedAt: now, available };
  return available;
}

/** Records one failed LOGIN in all three counters using a single row. */
export async function recordLoginFailure(
  db: D1Database,
  bucket: LoginAttemptBucket,
  ts: string,
): Promise<void> {
  if (!(await loginFailureBudgetAvailable(db))) {
    // The daily budget is exhausted (an ongoing attack). Stop writing so D1
    // stays usable for real traffic, and fall back to the per-isolate burst cap
    // so guessing still slows down.
    const burstKey = `login-budget:${bucket.ipBucketHash}`;
    assertBurstNotExceeded(burstKey);
    noteBurstFailure(burstKey);
    return;
  }
  await db
    .prepare(
      "INSERT INTO login_fail (ts, subject_hash, ip_hash, account_hash) VALUES (?, ?, ?, ?)",
    )
    .bind(ts, bucket.subjectHash, bucket.ipBucketHash, bucket.accountBucketHash)
    .run();
}

export interface SelfPasswordAttemptBucket {
  hash: string;
}

/**
 * Separate limiter for `/admin/me/password` old-password guesses (audit S-01).
 * It reuses the LOGIN attempt rows with its own key prefix so it never shares
 * counters with a normal login bucket.
 */
export async function assertSelfPasswordChangeAllowed(
  db: D1Database,
  secret: string,
  ip: string,
  adminId: number,
): Promise<SelfPasswordAttemptBucket> {
  const hash = await ipHash(`admin-self-password:${adminId}:${ip}`, secret);
  const [count] = await countLoginFailures(db, [hash]);
  if ((count ?? 0) >= RATE_LIMIT_MAX_FAILURES) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
  return { hash };
}

export async function recordSelfPasswordChangeFailure(
  db: D1Database,
  bucket: SelfPasswordAttemptBucket,
  hint: string,
  ts: string,
): Promise<void> {
  await db
    .prepare("INSERT INTO attempt_log (ip_hash, username_or_token_hint, kind, ts) VALUES (?, ?, 'LOGIN', ?)")
    .bind(bucket.hash, hint, ts)
    .run();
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
