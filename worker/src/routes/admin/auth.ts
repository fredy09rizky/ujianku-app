import { Hono } from "hono";
import type {
  AdminAccountRow,
  AdminProfile,
  AdminRole,
  AdminStatus,
  DashboardData,
  LoginAdminData,
} from "@ujianku/shared";
import {
  adminCreateSchema,
  adminLoginSchema,
  adminPasswordProblem,
  adminSelfPasswordSchema,
  adminUpdateSchema,
  nowIso,
  RED_FLAG_EVENT_TYPES,
  wibDayRange,
} from "@ujianku/shared";
import type { AppEnv } from "../../env";
import { allRows, first, isUniqueConstraintError, bindMarks } from "../../lib/db";
import { writeEvent } from "../../lib/audit";
import {
  generateSid,
  hashPassword,
  verifyPassword,
  verifyPasswordOrDummy,
} from "../../lib/crypto";
import { WorkerError } from "../../lib/errors";
import { closeExpiredExams, examScopeSql, listUjianAdmin } from "../../lib/exams";
import {
  appTrafficAllowed,
  assertLoginAllowed,
  assertSelfPasswordChangeAllowed,
  clientIp,
  maskHint,
  recordLoginFailure,
  recordSelfPasswordChangeFailure,
} from "../../lib/rate-limit";
import { assertOwner, isOwner, signAdminSession } from "../../lib/session";
import { ok } from "../../lib/response";
import { parseBody, parsePositiveId } from "../../lib/validate";

export const adminPublicRoutes = new Hono<AppEnv>();

interface AdminRow {
  id: number;
  username: string;
  pw_hash: string;
  nama_display: string;
  role: AdminRole;
  status: AdminStatus;
  active_session_id: string | null;
  created_at: string;
}

interface KelasRefRow {
  id: number;
  nama: string;
}

interface KelasAssignmentRow extends KelasRefRow {
  admin_id: number;
}

async function loadKelasRefs(db: D1Database, adminId: number): Promise<KelasRefRow[]> {
  return allRows<KelasRefRow>(
    db,
    `SELECT k.id, k.nama FROM admin_kelas ak
     JOIN kelas k ON k.id = ak.kelas_id
     WHERE ak.admin_id = ?
     ORDER BY k.nama ASC`,
    adminId,
  );
}

async function buildProfile(db: D1Database, row: AdminRow): Promise<AdminProfile> {
  const kelas = row.role === "OWNER" ? [] : await loadKelasRefs(db, row.id);
  return {
    id: row.id,
    username: row.username,
    nama_display: row.nama_display,
    role: row.role,
    status: row.status,
    kelas_ids: kelas.map((item) => item.id),
    kelas_nama: kelas.map((item) => item.nama),
  };
}

async function buildAccounts(db: D1Database): Promise<AdminAccountRow[]> {
  const rows = await allRows<AdminRow>(
    db,
    "SELECT id, username, nama_display, role, status, active_session_id, created_at FROM admin ORDER BY created_at ASC",
  );
  // One query for every assignment instead of one query per admin (N+1): the
  // account page lists every teacher at once. Rows stay ordered by class name so
  // each account's `kelas_nama` keeps the same order as before.
  const assignments = await allRows<KelasAssignmentRow>(
    db,
    `SELECT ak.admin_id AS admin_id, k.id AS id, k.nama AS nama
     FROM admin_kelas ak
     JOIN kelas k ON k.id = ak.kelas_id
     ORDER BY ak.admin_id ASC, k.nama ASC`,
  );
  const kelasByAdmin = new Map<number, KelasRefRow[]>();
  for (const assignment of assignments) {
    const list = kelasByAdmin.get(assignment.admin_id) ?? [];
    list.push({ id: assignment.id, nama: assignment.nama });
    kelasByAdmin.set(assignment.admin_id, list);
  }
  return rows.map((row) => {
    const kelas = row.role === "OWNER" ? [] : (kelasByAdmin.get(row.id) ?? []);
    return {
      id: row.id,
      username: row.username,
      nama_display: row.nama_display,
      role: row.role,
      status: row.status,
      kelas_ids: kelas.map((item) => item.id),
      kelas_nama: kelas.map((item) => item.nama),
      created_at: row.created_at,
    };
  });
}

async function assertKelasExist(db: D1Database, kelasIds: number[]): Promise<void> {
  if (kelasIds.length === 0) {
    return;
  }
  const unique = Array.from(new Set(kelasIds));
  const rows = await allRows<{ id: number }>(
    db,
    `SELECT id FROM kelas WHERE id IN (${bindMarks(unique.length)})`,
    ...unique,
  );
  if (rows.length !== unique.length) {
    throw new WorkerError("VALIDASI_GAGAL", "Ada kelas yang tidak ditemukan.", 400);
  }
}

function kelasAssignmentStatements(
  db: D1Database,
  adminId: number,
  kelasIds: number[],
): D1PreparedStatement[] {
  const unique = Array.from(new Set(kelasIds));
  return [
    db.prepare("DELETE FROM admin_kelas WHERE admin_id = ?").bind(adminId),
    ...unique.map((kelasId) =>
      db.prepare("INSERT INTO admin_kelas (admin_id, kelas_id) VALUES (?, ?)").bind(adminId, kelasId),
    ),
  ];
}

adminPublicRoutes.post("/login", async (c) => {
  const body = await parseBody(c, adminLoginSchema);
  const now = nowIso();
  const ip = clientIp(c);
  const loginBucket = await assertLoginAllowed(
    c.env.DB,
    c.env.SESSION_SECRET,
    ip,
    "admin",
    body.username,
  );
  const row = await first<AdminRow>(
    c.env.DB,
    "SELECT id, username, pw_hash, nama_display, role, status, active_session_id, created_at FROM admin WHERE username = ?",
    body.username,
  );
  const valid = await verifyPasswordOrDummy(body.password, row?.pw_hash ?? null);
  if (!row || !valid) {
    await recordLoginFailure(c.env.DB, loginBucket, now);
    throw new WorkerError("LOGIN_GAGAL", undefined, 401);
  }
  if (row.status !== "AKTIF") {
    await recordLoginFailure(c.env.DB, loginBucket, now);
    throw new WorkerError(
      "LOGIN_GAGAL",
      "Akun ini dinonaktifkan oleh pemilik. Hubungi pemilik untuk mengaktifkan kembali.",
      401,
    );
  }
  // A valid password must not be usable to churn session rows forever.
  if (!appTrafficAllowed(`admin-login:${row.id}`, 0)) {
    throw new WorkerError("RATE_LIMIT", undefined, 429);
  }
  // A new login always replaces the previous browser session: one admin account
  // runs on one device at a time (owner policy).
  const sid = generateSid();
  await c.env.DB.prepare("UPDATE admin SET active_session_id = ?, last_active_at = ? WHERE id = ?")
    .bind(sid, now, row.id)
    .run();
  const sessionToken = await signAdminSession(row.id, sid, row.role, c.env.SESSION_SECRET);
  const data: LoginAdminData = {
    session_token: sessionToken,
    admin: await buildProfile(c.env.DB, row),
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
  // No `pw_hash`: the profile response never needs the password digest.
  const row = await first<AdminRow>(
    c.env.DB,
    "SELECT id, username, nama_display, role, status, active_session_id, created_at FROM admin WHERE id = ?",
    admin.id,
  );
  if (!row) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  return ok(c, await buildProfile(c.env.DB, row));
});

/**
 * Changes the signed-in account's own password. The current password is always
 * required and the session is ended afterwards, so a stolen browser session
 * cannot silently rotate the password (owner policy, 7 Dec 2026).
 */
adminAccountRoutes.post("/me/password", async (c) => {
  const body = await parseBody(c, adminSelfPasswordSchema);
  const admin = c.get("admin");
  const policyProblem = adminPasswordProblem(body.password_baru, admin.username);
  if (policyProblem) {
    throw new WorkerError("VALIDASI_GAGAL", policyProblem, 400);
  }
  const attemptBucket = await assertSelfPasswordChangeAllowed(
    c.env.DB,
    c.env.SESSION_SECRET,
    clientIp(c),
    admin.id,
  );
  const row = await first<AdminRow>(
    c.env.DB,
    "SELECT id, username, pw_hash, nama_display, role, status, active_session_id, created_at FROM admin WHERE id = ?",
    admin.id,
  );
  if (!row) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  const valid = await verifyPassword(body.password_lama, row.pw_hash);
  if (!valid) {
    await recordSelfPasswordChangeFailure(
      c.env.DB,
      attemptBucket,
      maskHint(row.username),
      nowIso(),
    );
    throw new WorkerError("PASSWORD_LAMA_SALAH", undefined, 403);
  }
  const pwHash = await hashPassword(body.password_baru);
  await c.env.DB.prepare("UPDATE admin SET pw_hash = ?, active_session_id = NULL WHERE id = ?")
    .bind(pwHash, row.id)
    .run();
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "GANTI_PASSWORD_SENDIRI",
      oleh_admin: admin.id,
    },
  });
  return ok(c, { keluar: true });
});

adminAccountRoutes.get("/dashboard", async (c) => {
  // Close exams whose window has passed before counting "active" exams, so the
  // dashboard never reports an exam that is already over.
  await closeExpiredExams(c.env.DB, nowIso());
  const range = wibDayRange();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const redbindMarks = bindMarks(RED_FLAG_EVENT_TYPES.length);
  const admin = c.get("admin");
  const viewer = isOwner(c) ? null : { adminId: admin.id };
  const examScope = examScopeSql(viewer);
  const examScopeWhere = examScope.sql ? `AND ${examScope.sql}` : "";
  // Pre-session red flags (device check, login from another device) have no
  // `ujian_id`; an inner join would hide them from the guru dashboard.
  const examScopeOrNullWhere = examScope.sql
    ? `AND (u.id IS NULL OR ${examScope.sql})`
    : "";
  const ujianHariIni = await first<{ n: number }>(
    c.env.DB,
    // The scope fragment is written against the `u` alias, so the table MUST be
    // aliased here (guru dashboard used to 500 with "no such column: u.created_by").
    `SELECT COUNT(*) AS n FROM ujian u
     WHERE u.window_start < ? AND u.window_end > ? AND u.status != 'DIBATALKAN' ${examScopeWhere}`,
    range.endIso,
    range.startIso,
    ...examScope.params,
  );
  const ujianAktif = await first<{ n: number }>(
    c.env.DB,
    `SELECT COUNT(*) AS n FROM ujian u WHERE u.status = 'AKTIF' ${examScopeWhere}`,
    ...examScope.params,
  );
  const scopedKelas = admin.kelas_ids;
  const siswaTotal = isOwner(c)
    ? await first<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM siswa WHERE status = 'AKTIF'")
    : scopedKelas.length === 0
      ? { n: 0 }
      : await first<{ n: number }>(
          c.env.DB,
          `SELECT COUNT(*) AS n FROM siswa
           WHERE status = 'AKTIF' AND kelas_id IN (${bindMarks(scopedKelas.length)})`,
          ...scopedKelas,
        );
  const sesiAktif = isOwner(c)
    ? await first<{ n: number }>(
        c.env.DB,
        "SELECT COUNT(*) AS n FROM sesi_ujian WHERE status IN ('BERJALAN','TERPUTUS','TERKUNCI')",
      )
    : scopedKelas.length === 0
      ? { n: 0 }
      : await first<{ n: number }>(
          c.env.DB,
          `SELECT COUNT(*) AS n FROM sesi_ujian su
           JOIN siswa s ON s.id = su.siswa_id
           JOIN ujian u ON u.id = su.ujian_id
           WHERE su.status IN ('BERJALAN','TERPUTUS','TERKUNCI')
             AND s.kelas_id IN (${bindMarks(scopedKelas.length)}) ${examScopeWhere}`,
          ...scopedKelas,
          ...examScope.params,
        );
  const anomali = isOwner(c)
    ? await first<{ n: number }>(
        c.env.DB,
        `SELECT COUNT(*) AS n FROM event_log WHERE ts >= ? AND type IN (${redbindMarks})`,
        since24h,
        ...RED_FLAG_EVENT_TYPES,
      )
    : scopedKelas.length === 0
      ? { n: 0 }
      : await first<{ n: number }>(
          c.env.DB,
          `SELECT COUNT(*) AS n FROM event_log e
           JOIN siswa s ON s.id = e.siswa_id
           LEFT JOIN ujian u ON u.id = e.ujian_id
           WHERE e.ts >= ? AND e.type IN (${redbindMarks})
             AND s.kelas_id IN (${bindMarks(scopedKelas.length)}) ${examScopeOrNullWhere}`,
          since24h,
          ...RED_FLAG_EVENT_TYPES,
          ...scopedKelas,
          ...examScope.params,
        );
  const ujian = (await listUjianAdmin(c.env.DB, viewer)).slice(0, 5);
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

adminAccountRoutes.get("/admins", async (c) => {
  assertOwner(c);
  return ok(c, await buildAccounts(c.env.DB), 200);
});

adminAccountRoutes.post("/admins", async (c) => {
  assertOwner(c);
  const body = await parseBody(c, adminCreateSchema);
  const policyProblem = adminPasswordProblem(body.password, body.username);
  if (policyProblem) {
    throw new WorkerError("VALIDASI_GAGAL", policyProblem, 400);
  }
  const kelasIds = body.kelas_ids ?? [];
  await assertKelasExist(c.env.DB, kelasIds);
  const now = nowIso();
  const pwHash = await hashPassword(body.password);
  let insertedId: number;
  try {
    // Teacher account and class assignments are one transaction. Assignment
    // statements resolve the ID by the unique username inside the same batch.
    await c.env.DB.batch([
      c.env.DB.prepare(
        "INSERT INTO admin (username, pw_hash, nama_display, role, status, active_session_id, created_at) VALUES (?, ?, ?, 'ADMIN', 'AKTIF', NULL, ?)",
      ).bind(body.username, pwHash, body.nama_display, now),
      ...kelasIds.map((kelasId) =>
        c.env.DB.prepare(
          "INSERT INTO admin_kelas (admin_id, kelas_id) SELECT id, ? FROM admin WHERE username = ?",
        ).bind(kelasId, body.username),
      ),
    ]);
    const inserted = await first<{ id: number }>(
      c.env.DB,
      "SELECT id FROM admin WHERE username = ?",
      body.username,
    );
    if (!inserted) {
      throw new WorkerError("INTERNAL", undefined, 500);
    }
    insertedId = inserted.id;
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new WorkerError("VALIDASI_GAGAL", "Username guru sudah dipakai.", 409);
    }
    throw error;
  }
  // PLAN 11.7: every admin write action leaves one ADMIN_ACTION trail entry.
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: now,
    detail: {
      action: "BUAT_AKUN_GURU",
      oleh_admin: c.get("admin").id,
      admin_id: insertedId,
      username: body.username,
      kelas_ids: kelasIds,
    },
  });
  const accounts = await buildAccounts(c.env.DB);
  const created = accounts.find((row) => row.id === insertedId);
  if (!created) {
    throw new WorkerError("INTERNAL", undefined, 500);
  }
  return ok(c, created, 201);
});

adminAccountRoutes.patch("/admins/:id", async (c) => {
  assertOwner(c);
  const id = parsePositiveId(c.req.param("id"), "ID admin");
  const body = await parseBody(c, adminUpdateSchema);
  const target = await first<AdminRow>(
    c.env.DB,
    "SELECT id, username, pw_hash, nama_display, role, status, active_session_id, created_at FROM admin WHERE id = ?",
    id,
  );
  if (!target) {
    throw new WorkerError("VALIDASI_GAGAL", "Akun guru tidak ditemukan.", 404);
  }
  if (target.role === "OWNER") {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Akun pemilik tidak bisa diubah dari halaman ini. Gunakan Ubah password saya.",
      409,
    );
  }
  if (body.password) {
    const policyProblem = adminPasswordProblem(body.password, target.username);
    if (policyProblem) {
      throw new WorkerError("VALIDASI_GAGAL", policyProblem, 400);
    }
  }
  if (body.kelas_ids !== undefined) {
    await assertKelasExist(c.env.DB, body.kelas_ids);
  }
  const nextName = body.nama_display ?? target.nama_display;
  const nextStatus = body.status ?? target.status;
  const nextHash = body.password ? await hashPassword(body.password) : target.pw_hash;
  // A password reset or a deactivation ends the target's browser session at once
  // (owner policy): a stolen session must not outlive the reset.
  const endSession = Boolean(body.password) || nextStatus !== "AKTIF";
  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE admin SET nama_display = ?, status = ?, pw_hash = ?,
         active_session_id = CASE WHEN ? THEN NULL ELSE active_session_id END
       WHERE id = ?`,
    ).bind(nextName, nextStatus, nextHash, endSession ? 1 : 0, id),
  ];
  if (body.kelas_ids !== undefined) {
    statements.push(...kelasAssignmentStatements(c.env.DB, id, body.kelas_ids));
  }
  await c.env.DB.batch(statements);
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: body.password ? "RESET_PASSWORD_GURU" : "UBAH_AKUN_GURU",
      oleh_admin: c.get("admin").id,
      admin_id: id,
      status: nextStatus,
      kelas_diubah: body.kelas_ids !== undefined,
    },
  });
  const accounts = await buildAccounts(c.env.DB);
  const updated = accounts.find((row) => row.id === id);
  if (!updated) {
    throw new WorkerError("INTERNAL", undefined, 500);
  }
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
    "SELECT id, username, pw_hash, nama_display, role, status, active_session_id, created_at FROM admin WHERE id = ?",
    id,
  );
  if (!target) {
    throw new WorkerError("VALIDASI_GAGAL", "Akun guru tidak ditemukan.", 404);
  }
  if (target.role === "OWNER") {
    throw new WorkerError("VALIDASI_GAGAL", "Akun pemilik tidak bisa dihapus.", 409);
  }
  // History must stay intact: an admin who created an exam or issued a backup
  // token cannot be deleted. Without these checks the FK/trigger error surfaces
  // as a generic INTERNAL 500.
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
      "Akun guru ini punya riwayat ujian atau token cadangan. Riwayat tidak boleh hilang; nonaktifkan akunnya saja.",
      409,
    );
  }
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM admin_kelas WHERE admin_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM admin WHERE id = ?").bind(id),
  ]);
  await writeEvent(c.env.DB, {
    type: "ADMIN_ACTION",
    ts: nowIso(),
    detail: {
      action: "HAPUS_AKUN_GURU",
      oleh_admin: c.get("admin").id,
      admin_id: id,
      username: target.username,
    },
  });
  return ok(c, { dihapus: true });
});
