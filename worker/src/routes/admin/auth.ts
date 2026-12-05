import { Hono } from "hono";
import type { AdminAccountRow, AdminRole, DashboardData, LoginAdminData } from "@ujianku/shared";
import {
  adminCreateSchema,
  adminLoginSchema,
  adminUpdateSchema,
  nowIso,
  RED_FLAG_EVENT_TYPES,
  wibDayRange,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, first, isUniqueConstraintError, bindMarks } from "../../lib/db";
import { generateSid, hashPassword, verifyPassword } from "../../lib/crypto";
import { WorkerError } from "../../lib/errors";
import { listUjianAdmin } from "../../lib/exams";
import { clientIp, assertNotRateLimited, maskHint, recordFailure } from "../../lib/rate-limit";
import { assertOwner, signAdminSession } from "../../lib/session";
import { ok } from "../../lib/response";
import { parseBody, parsePositiveId } from "../../lib/validate";

export const adminPublicRoutes = new Hono<AppEnv>();

interface AdminRow {
  id: number;
  username: string;
  pw_hash: string;
  nama_display: string;
  role: AdminRole;
  active_session_id: string | null;
  created_at: string;
}

adminPublicRoutes.post("/login", async (c) => {
  const body = await parseBody(c, adminLoginSchema);
  const now = nowIso();
  const hash = await assertNotRateLimited(
    c.env.DB,
    c.env.SESSION_SECRET,
    clientIp(c),
    "LOGIN",
    "admin",
  );
  const row = await first<AdminRow>(
    c.env.DB,
    "SELECT id, username, pw_hash, nama_display, role, active_session_id, created_at FROM admin WHERE username = ?",
    body.username,
  );
  const valid = row ? await verifyPassword(body.password, row.pw_hash) : false;
  if (!row || !valid) {
    await recordFailure(c.env.DB, hash, "LOGIN", maskHint(body.username), now);
    throw new WorkerError("LOGIN_GAGAL", undefined, 401);
  }
  const sid = generateSid();
  await c.env.DB.prepare("UPDATE admin SET active_session_id = ? WHERE id = ?")
    .bind(sid, row.id)
    .run();
  const sessionToken = await signAdminSession(row.id, sid, row.role, c.env.SESSION_SECRET);
  const data: LoginAdminData = {
    session_token: sessionToken,
    admin: {
      id: row.id,
      username: row.username,
      nama_display: row.nama_display,
      role: row.role,
    },
  };
  return ok(c, data);
});

export const adminAccountRoutes = new Hono<AppEnv>();

adminAccountRoutes.post("/logout", async (c) => {
  const admin = c.get("admin");
  await c.env.DB.prepare(
    "UPDATE admin SET active_session_id = NULL WHERE id = ? AND active_session_id = ?",
  )
    .bind(admin.id, admin.sid)
    .run();
  return ok(c, { keluar: true });
});

adminAccountRoutes.get("/me", async (c) => {
  const admin = c.get("admin");
  return ok(c, {
    id: admin.id,
    username: admin.username,
    nama_display: admin.nama_display,
    role: admin.role,
  });
});

adminAccountRoutes.get("/dashboard", async (c) => {
  const range = wibDayRange();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const redbindMarks = bindMarks(RED_FLAG_EVENT_TYPES.length);
  const ujianHariIni = await first<{ n: number }>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM ujian WHERE window_start < ? AND window_end > ? AND status != 'DIBATALKAN'",
    range.endIso,
    range.startIso,
  );
  const ujianAktif = await first<{ n: number }>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM ujian WHERE status = 'AKTIF'",
  );
  const siswaTotal = await first<{ n: number }>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM siswa WHERE status = 'AKTIF'",
  );
  const sesiAktif = await first<{ n: number }>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM sesi_ujian WHERE status IN ('BERJALAN','TERPUTUS','TERKUNCI')",
  );
  const anomali = await first<{ n: number }>(
    c.env.DB,
    `SELECT COUNT(*) AS n FROM event_log WHERE ts >= ? AND type IN (${redbindMarks})`,
    since24h,
    ...RED_FLAG_EVENT_TYPES,
  );
  const ujian = (await listUjianAdmin(c.env.DB)).slice(0, 5);
  const data: DashboardData = {
    ujian_hari_ini: ujianHariIni?.n ?? 0,
    ujian_aktif: ujianAktif?.n ?? 0,
    siswa_total: siswaTotal?.n ?? 0,
    sesi_aktif: sesiAktif?.n ?? 0,
    anomali_24jam: anomali?.n ?? 0,
    ujian,
  };
  return ok(c, data, 200);
});

async function ownerCount(db: D1Database): Promise<number> {
  const row = await first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM admin WHERE role = 'OWNER'");
  return row?.n ?? 0;
}

adminAccountRoutes.get("/admins", async (c) => {
  assertOwner(c);
  const rows = await allRows<AdminAccountRow>(
    c.env.DB,
    "SELECT id, username, nama_display, role, created_at FROM admin ORDER BY created_at ASC",
  );
  return ok(c, rows, 200);
});

adminAccountRoutes.post("/admins", async (c) => {
  assertOwner(c);
  const body = await parseBody(c, adminCreateSchema);
  const now = nowIso();
  const pwHash = await hashPassword(body.password);
  try {
    await c.env.DB.prepare(
      "INSERT INTO admin (username, pw_hash, nama_display, role, active_session_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
    )
      .bind(body.username, pwHash, body.nama_display, body.role, now)
      .run();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new WorkerError("VALIDASI_GAGAL", "Username admin sudah dipakai.", 409);
    }
    throw error;
  }
  const row = await first<AdminAccountRow>(
    c.env.DB,
    "SELECT id, username, nama_display, role, created_at FROM admin WHERE username = ?",
    body.username,
  );
  return ok(c, row, 201);
});

adminAccountRoutes.patch("/admins/:id", async (c) => {
  assertOwner(c);
  const id = parsePositiveId(c.req.param("id"), "ID admin");
  const body = await parseBody(c, adminUpdateSchema);
  const target = await first<AdminRow>(
    c.env.DB,
    "SELECT id, username, pw_hash, nama_display, role, active_session_id, created_at FROM admin WHERE id = ?",
    id,
  );
  if (!target) {
    throw new WorkerError("VALIDASI_GAGAL", "Akun admin tidak ditemukan.", 404);
  }
  if (target.role === "OWNER" && body.role === "ADMIN" && (await ownerCount(c.env.DB)) <= 1) {
    throw new WorkerError("VALIDASI_GAGAL", "Harus ada minimal satu akun OWNER.", 409);
  }
  const nextName = body.nama_display ?? target.nama_display;
  const nextRole = body.role ?? target.role;
  const nextHash = body.password ? await hashPassword(body.password) : target.pw_hash;
  // Only admin accounts get the stronger reset policy (owner decision 5 Dec):
  // changing a password invalidates the target's existing browser session so a
  // stolen session cannot outlive the reset. Student resets are untouched to
  // avoid logging a student out in the middle of an exam.
  const passwordChanged = Boolean(body.password);
  await c.env.DB.prepare(
    `UPDATE admin SET nama_display = ?, role = ?, pw_hash = ?,
       active_session_id = CASE WHEN ? THEN NULL ELSE active_session_id END
     WHERE id = ?`,
  )
    .bind(nextName, nextRole, nextHash, passwordChanged ? 1 : 0, id)
    .run();
  const updated = await first<AdminAccountRow>(
    c.env.DB,
    "SELECT id, username, nama_display, role, created_at FROM admin WHERE id = ?",
    id,
  );
  return ok(c, updated);
});

adminAccountRoutes.delete("/admins/:id", async (c) => {
  assertOwner(c);
  const id = parsePositiveId(c.req.param("id"), "ID admin");
  const admin = c.get("admin");
  if (id === admin.id) {
    throw new WorkerError("VALIDASI_GAGAL", "Kamu tidak bisa menghapus akunmu sendiri.", 409);
  }
  const target = await first<AdminRow>(
    c.env.DB,
    "SELECT id, username, pw_hash, nama_display, role, active_session_id, created_at FROM admin WHERE id = ?",
    id,
  );
  if (!target) {
    throw new WorkerError("VALIDASI_GAGAL", "Akun admin tidak ditemukan.", 404);
  }
  if (target.role === "OWNER" && (await ownerCount(c.env.DB)) <= 1) {
    throw new WorkerError("VALIDASI_GAGAL", "Harus ada minimal satu akun OWNER.", 409);
  }
  // History must stay intact: an admin who created an exam or issued a backup
  // token cannot be deleted (same rule as students and exams). Without these
  // checks the FK/trigger error surfaces as a generic INTERNAL 500.
  const createdExam = await first<{ n: number }>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM ujian WHERE created_by = ?",
    id,
  );
  const issuedBackup = await first<{ n: number }>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM token_cadangan WHERE issued_by = ?",
    id,
  );
  if ((createdExam?.n ?? 0) > 0 || (issuedBackup?.n ?? 0) > 0) {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Akun guru ini punya riwayat ujian atau token cadangan. Riwayat tidak boleh hilang; ubah perannya menjadi Admin biasa bila aksesnya perlu dikurangi.",
      409,
    );
  }
  await c.env.DB.prepare("DELETE FROM admin WHERE id = ?").bind(id).run();
  return ok(c, { dihapus: true });
});
