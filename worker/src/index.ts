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

async function purgeExpired(env: Env): Promise<void> {
  const eventCutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const attemptCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  await env.DB.prepare("DELETE FROM event_log WHERE ts < ?").bind(eventCutoff).run();
  await env.DB.prepare("DELETE FROM attempt_log WHERE ts < ?").bind(attemptCutoff).run();
  // Expired preflight passes are useless; dropping them keeps the table small.
  await env.DB.prepare("DELETE FROM preflight_lulus WHERE expires_at < ?").bind(nowIso()).run();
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
