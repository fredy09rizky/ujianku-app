import { Hono } from "hono";
import type { SettingsData } from "@ujianku/shared";
import { nowIso, settingsUpdateSchema } from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { writeEvent } from "../../lib/audit";
import { loadSettings, saveSettings } from "../../lib/settings";
import { assertOwner } from "../../lib/session";
import { ok } from "../../lib/response";
import { parseBody } from "../../lib/validate";

export const settingsRoutes = new Hono<AppEnv>();

// Global exam policy is owner-only: a guru changing it would silently affect
// every other teacher's exams (owner decision 7 Dec 2026).
settingsRoutes.get("/settings", async (c) => {
  assertOwner(c);
  const settings = await loadSettings(c.env.DB);
  const data: SettingsData = { settings };
  return ok(c, data);
});

settingsRoutes.put("/settings", async (c) => {
  assertOwner(c);
  const body = await parseBody(c, settingsUpdateSchema);
  const settings = await saveSettings(c.env.DB, body);
  // PLAN 11.7: changing global exam policy is an admin write worth auditing.
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "UBAH_SETTINGS",
      oleh_admin: c.get("admin").id,
      fields: Object.keys(body),
    },
  });
  const data: SettingsData = { settings };
  return ok(c, data);
});
