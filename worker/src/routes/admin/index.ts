import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { requireAdmin } from "../../lib/session";
import { adminAccountRoutes, adminPublicRoutes } from "./auth";
import { masterRoutes } from "./master";
import { examRoutes } from "./exams";
import { beritaAcaraRoutes } from "./berita-acara";
import { monitorRoutes } from "./monitor";
import { exportRoutes } from "./exports";
import { settingsRoutes } from "./settings";

export { adminPublicRoutes };

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use("*", requireAdmin);

adminRoutes.route("/", adminAccountRoutes);
adminRoutes.route("/", masterRoutes);
adminRoutes.route("/", examRoutes);
adminRoutes.route("/", beritaAcaraRoutes);
adminRoutes.route("/", monitorRoutes);
adminRoutes.route("/", exportRoutes);
adminRoutes.route("/", settingsRoutes);
