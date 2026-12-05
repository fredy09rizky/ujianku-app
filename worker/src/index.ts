import { Hono } from "hono";
import { nowIso, type HealthData } from "@ujianku/shared";
import type { Env, AppEnv } from "./env";
import appRoutes from "./routes/app";
import { adminPublicRoutes, adminRoutes } from "./routes/admin";
import { failFromError } from "./lib/errors";
import { fail, ok } from "./lib/response";

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  c.set("serverTime", new Date().toISOString());
  await next();
});

/**
 * Baseline security headers for the admin SPA and API responses.
 *
 * The session token travels in the Authorization header (never a cookie), so
 * there is no CSRF surface to protect; these headers cover clickjacking,
 * MIME sniffing, and referrer leakage instead.
 */
app.use("*", async (c, next) => {
  await next();
  const original = c.res;
  if (!original || original.status === 101) {
    return;
  }
  const headers = new Headers(original.headers);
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
  // Only the SPA shell needs a CSP. Responses proxied from the static asset
  // binding have immutable headers, so a new Response is built around them.
  const isHtml = (headers.get("Content-Type") ?? "").includes("text/html");
  if (isHtml && !headers.has("Content-Security-Policy")) {
    headers.set(
      "Content-Security-Policy",
      [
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
      ].join("; "),
    );
  }
  c.res = new Response(original.body, {
    status: original.status,
    statusText: original.statusText,
    headers,
  });
});

app.get("/health", (c) => {
  const data: HealthData = {
    name: "UjianKu API",
    version: "1.0.0",
    environment: c.env.ENVIRONMENT ?? "production",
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
 * Deletes old rows in bounded batches. A single unbounded DELETE over 90 days of
 * `event_log` can exceed the free plan's limits; chunking keeps every statement
 * small and lets the cron trigger finish. Each loop iteration is one D1 query, so
 * the cap (30) stays below the 50-subrequest limit even with the other cleanup.
 */
async function purgeInChunks(env: Env, table: "event_log" | "attempt_log", cutoff: string): Promise<void> {
  for (let chunk = 0; chunk < 30; chunk += 1) {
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
  const eventCutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const attemptCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  try {
    await purgeInChunks(env, "event_log", eventCutoff);
    await purgeInChunks(env, "attempt_log", attemptCutoff);
    // Expired preflight passes are useless; dropping them keeps the table small.
    await env.DB.prepare("DELETE FROM preflight_lulus WHERE expires_at < ?").bind(nowIso()).run();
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
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    await purgeExpired(env);
  },
} satisfies ExportedHandler<Env>;
