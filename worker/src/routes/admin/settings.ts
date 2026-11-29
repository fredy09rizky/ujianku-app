import { Hono } from "hono";
import type { SettingsData } from "@ujianku/shared";
import { settingsUpdateSchema } from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { loadSettings, saveSettings } from "../../lib/settings";
import { ok } from "../../lib/response";
import { parseBody } from "../../lib/validate";

export const settingsRoutes = new Hono<AppEnv>();

settingsRoutes.get("/settings", async (c) => {
  const settings = await loadSettings(c.env.DB);
  const data: SettingsData = { settings };
  return ok(c, data);
});

settingsRoutes.put("/settings", async (c) => {
  const body = await parseBody(c, settingsUpdateSchema);
  const settings = await saveSettings(c.env.DB, body);
  const data: SettingsData = { settings };
  return ok(c, data);
});
