import { Hono } from "hono";
import { EVENT_RETENTION_DAYS, nowIso, type HealthData } from "@ujianku/shared";
import type { Env, AppEnv } from "./env";
import appRoutes from "./routes/app";
import { adminPublicRoutes, adminRoutes } from "./routes/admin";
import { failFromError } from "./lib/errors";
import { fail, ok } from "./lib/response";
import { refreshRevokedSerials } from "./lib/attestation-crl";
import { closeExpiredExams } from "./lib/exams";

const app = new Hono<AppEnv>();

const HSTS_VALUE = "max-age=31536000; includeSubDomains";
/** Weekly audit purge schedule; must match `triggers.crons` in wrangler.jsonc. */
const PURGE_CRON = "0 3 * * SUN";
/** Key-attestation CRL refresh; Google serves it with max-age=86400. */
const CRL_CRON = "0 */6 * * *";

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4) {
    return false;
  }
  const numbers = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (numbers.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [first, second] = numbers as [number, number, number, number];
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

/**
 * Plain-HTTP requests are upgraded only for real public hosts. Localhost, LAN
 * addresses, and mDNS names stay reachable over HTTP so `wrangler dev` and the
 * local smoke/UI scripts keep working.
 */
function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    return true;
  }
  if (host === "::1" || host === "0:0:0:0:0:0:0:1") {
    return true;
  }
  if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) {
    return true;
  }
  return isPrivateIpv4(host);
}

/**
 * Baseline security headers for the admin SPA and API responses.
 *
 * The session token travels in the Authorization header (never a cookie), so
 * there is no CSRF surface to protect; these headers cover clickjacking,
 * MIME sniffing, and referrer leakage instead.
 */
app.use("*", async (c, next) => {
  c.set("serverTime", new Date().toISOString());
  const requestUrl = new URL(c.req.url);
  const isHttpsRequest = requestUrl.protocol === "https:";
  if (requestUrl.protocol === "http:" && !isLocalHostname(requestUrl.hostname)) {
    // 308 keeps the method and body, so a form submitted over HTTP is replayed
    // to HTTPS instead of silently turning into a GET.
    requestUrl.protocol = "https:";
    const redirect = c.redirect(requestUrl.toString(), 308);
    redirect.headers.set("Strict-Transport-Security", HSTS_VALUE);
    return redirect;
  }
  await next();
  const original = c.res;
  if (!original || original.status === 101) {
    return;
  }
  const headers = new Headers(original.headers);
  headers.set("Strict-Transport-Security", HSTS_VALUE);
  if (!headers.has("X-Content-Type-Options")) {
    headers.set("X-Content-Type-Options", "nosniff");
  }
  if (!headers.has("X-Frame-Options")) {
    headers.set("X-Frame-Options", "DENY");
  }
  if (!headers.has("Referrer-Policy")) {
    headers.set("Referrer-Policy", "no-referrer");
  }
  if (!headers.has("Permissions-Policy")) {
    headers.set(
      "Permissions-Policy",
      "geolocation=(), microphone=(), camera=(), payment=(), usb=()",
    );
  }
  // ok()/fail() already set these; this covers the mobile routes that build
  // their JSON response directly (login, claim, heartbeat, finish, ...).
  const isJson = (headers.get("Content-Type") ?? "").toLowerCase().includes("application/json");
  if (isJson && !headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store");
    headers.set("Pragma", "no-cache");
  }
  // Only the SPA shell needs a CSP. Responses proxied from the static asset
  // binding have immutable headers, so a new Response is built around them.
  const isHtml = (headers.get("Content-Type") ?? "").includes("text/html");
  if (isHtml && !headers.has("Content-Security-Policy")) {
    const csp = [
      "default-src 'self'",
      // Vite emits an inline <style> for the Tailwind sheet.
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "font-src 'self' data:",
      "img-src 'self' data: blob:",
      // Berita acara preview is a blob: URL inside an <iframe> popup.
      "frame-src 'self' blob:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ];
    // Only on real HTTPS: forcing it on local http:// dev would rewrite Vite
    // assets to https and break the local UI test.
    if (isHttpsRequest) {
      csp.push("upgrade-insecure-requests");
    }
    headers.set("Content-Security-Policy", csp.join("; "));
  }
  c.res = new Response(original.body, {
    status: original.status,
    statusText: original.statusText,
    headers,
  });
});

/**
 * APK builds older than MIN_APP_BUILD receive 426 and must be updated before
 * they can call any student endpoint. Admin SPA/API, health, and assets are
 * unaffected. v17 sends X-App-Build from app.config; legacy v16 has no header
 * and is therefore blocked.
 *
 * The value lives in `wrangler.jsonc` (`vars.MIN_APP_BUILD`) so the client gate
 * can be lowered or raised as a config deploy only, after the matching APK is
 * actually distributed. A missing value fails closed (17) instead of opening the
 * gate by accident.
 */
app.use("/app/*", async (c, next) => {
  const raw = c.req.header("X-App-Build") ?? "";
  const build = Number.parseInt(raw, 10);
  const parsedMin = Number.parseInt(c.env.MIN_APP_BUILD ?? "", 10);
  const minBuild = Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : 17;
  if (!Number.isFinite(build) || build < minBuild) {
    return fail(c, "VERSI_APLIKASI_KEDALUARSA", undefined, 426);
  }
  await next();
});

app.get("/health", (c) => {
  const data: HealthData = {
    name: "UjianKu API",
    version: "1.0.0",
  };
  return ok(c, data);
});

app.route("/app", appRoutes);
app.route("/admin", adminPublicRoutes);
app.route("/admin", adminRoutes);

app.all("/app", (c) => fail(c, "VALIDASI_GAGAL", "Endpoint tidak ditemukan.", 404));
app.all("/app/*", (c) => fail(c, "VALIDASI_GAGAL", "Endpoint tidak ditemukan.", 404));
app.all("/admin", (c) => fail(c, "VALIDASI_GAGAL", "Endpoint tidak ditemukan.", 404));
app.all("/admin/*", (c) => fail(c, "VALIDASI_GAGAL", "Endpoint tidak ditemukan.", 404));

app.all("*", async (c) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    return fail(c, "VALIDASI_GAGAL", "Endpoint tidak ditemukan.", 404);
  }
  const response = await c.env.ASSETS.fetch(c.req.raw);
  if (response.status === 404) {
    const acceptsHtml = (c.req.header("Accept") ?? "").includes("text/html");
    if (acceptsHtml || c.req.path === "/") {
      const fallback = await c.env.ASSETS.fetch(
        new Request(new URL("/index.html", c.req.url), { method: "GET" }),
      );
      if (fallback.status !== 404) {
        return fallback;
      }
    }
  }
  return response;
});

app.onError((error, c) => failFromError(c, error));

/**
 * Deletes old rows in bounded batches. A single unbounded DELETE over the
 * retention window of `event_log` can exceed the free plan's limits; chunking
 * keeps every statement small and lets the cron trigger finish.
 *
 * Subrequest budget (free tier = 50 per invocation): the weekly cron runs
 * event_log (max 20) + attempt_log (max 9) + 1 preflight cleanup = at most 30
 * D1 queries, leaving headroom. Each table keeps the same 500-row batch, so both
 * are fully purged across the following weekly runs if one run hits its cap.
 */
async function purgeInChunks(
  env: Env,
  table: "event_log" | "attempt_log" | "login_fail",
  cutoff: string,
  maxChunks: number,
): Promise<void> {
  for (let chunk = 0; chunk < maxChunks; chunk += 1) {
    const result = await env.DB.prepare(
      `DELETE FROM ${table} WHERE id IN (SELECT id FROM ${table} WHERE ts < ? LIMIT 500)`,
    )
      .bind(cutoff)
      .run();
    if ((result.meta.changes ?? 0) === 0) {
      return;
    }
  }
}

async function purgeExpired(env: Env): Promise<void> {
  const eventCutoff = new Date(
    Date.now() - EVENT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  const attemptCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  try {
    // 20 + 4 + 8 + 1 + 1 = 34 subrequests, below the 50 free-tier limit.
    await purgeInChunks(env, "event_log", eventCutoff, 20);
    await purgeInChunks(env, "attempt_log", attemptCutoff, 4);
    await purgeInChunks(env, "login_fail", attemptCutoff, 8);
    // Expired preflight passes are useless; dropping them keeps the table small.
    await env.DB.prepare("DELETE FROM preflight_lulus WHERE expires_at < ?").bind(nowIso()).run();
    // Every nonce is single-use; expired rows are pure overhead.
    await env.DB.prepare("DELETE FROM attestation_nonce WHERE expires_at < ?").bind(nowIso()).run();
  } catch (error) {
    // A failed purge must be visible to the operator; silently doing nothing
    // makes the next week's purge bigger and hides an exhausted quota.
    console.error(
      "Cron purge gagal",
      error instanceof Error ? error.message : String(error),
    );
  }
}

export default {
  fetch: app.fetch,
  async scheduled(
    controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    // A manual local trigger (`/cdn-cgi/local/scheduled`) has an empty cron; run
    // both jobs so the operator can verify the whole schedule without waiting.
    const cron = controller.cron ?? "";
    const runAll = cron === "";
    if (runAll || cron === CRL_CRON) {
      // Safety net for owner decision 24 Dec 2026 (exams close on their own at
      // window_end): the admin routes already close expired exams on read, and
      // this keeps the stored status correct even on a day nobody opens admin.
      // It runs every 6 hours with the CRL refresh so no extra cron is needed.
      try {
        await closeExpiredExams(env.DB, nowIso());
      } catch (error) {
        console.error(
          "Cron tutup ujian gagal",
          error instanceof Error ? error.message : String(error),
        );
      }
      try {
        await refreshRevokedSerials(env);
      } catch (error) {
        // Keep the last-known-good CRL; the next run retries in a few hours.
        console.error(
          "Cron CRL attestation gagal",
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    if (runAll || cron === PURGE_CRON) {
      await purgeExpired(env);
    }
  },
} satisfies ExportedHandler<Env>;
