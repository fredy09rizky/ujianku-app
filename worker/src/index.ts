import { Hono } from "hono";
import type { HealthData } from "@ujianku/shared";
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
