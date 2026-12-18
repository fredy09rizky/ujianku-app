import type { Context, Next } from "hono";
import type {
  AdminRole,
  AdminStatus,
  Role,
  SessionPayload,
  SiswaStatus,
} from "@ujianku/shared";
import {
  ADMIN_IDLE_MINUTES,
  ADMIN_SESSION_HOURS,
  canManageExam,
  STUDENT_SESSION_HOURS,
} from "@ujianku/shared";
import type { AppEnv } from "../env";
import { allRows, first, parseNumberArray } from "./db";
import { WorkerError } from "./errors";
import {
  constantTimeEqual,
  fromBase64Url,
  fromUtf8,
  hmacSha256,
  toBase64Url,
  utf8,
} from "./crypto";

function isRole(value: unknown): value is Role {
  return value === "ADMIN" || value === "OWNER" || value === "SISWA";
}

export async function signSessionToken(
  uid: number,
  sid: string,
  role: Role,
  hours: number,
  secret: string,
): Promise<string> {
  const payload: SessionPayload = {
    uid,
    sid,
    role,
    exp: Math.floor(Date.now() / 1000) + Math.round(hours * 3600),
  };
  const body = toBase64Url(utf8(JSON.stringify(payload)));
  const signature = toBase64Url(await hmacSha256(secret, utf8(body)));
  return `${body}.${signature}`;
}

export async function signAdminSession(
  uid: number,
  sid: string,
  role: AdminRole,
  secret: string,
): Promise<string> {
  return signSessionToken(uid, sid, role, ADMIN_SESSION_HOURS, secret);
}

export async function signStudentSession(
  uid: number,
  sid: string,
  secret: string,
): Promise<string> {
  return signSessionToken(uid, sid, "SISWA", STUDENT_SESSION_HOURS, secret);
}

export async function verifySessionToken(
  token: string,
  secret: string,
): Promise<SessionPayload | null> {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const body = parts[0] ?? "";
  const signature = parts[1] ?? "";
  if (!body || !signature) {
    return null;
  }
  try {
    const expected = await hmacSha256(secret, utf8(body));
    const actual = fromBase64Url(signature);
    if (!constantTimeEqual(expected, actual)) {
      return null;
    }
    const decoded = JSON.parse(fromUtf8(fromBase64Url(body))) as unknown;
    if (typeof decoded !== "object" || decoded === null) {
      return null;
    }
    const record = decoded as Record<string, unknown>;
    if (
      typeof record.uid !== "number" ||
      !Number.isInteger(record.uid) ||
      typeof record.sid !== "string" ||
      record.sid.length < 8 ||
      !isRole(record.role) ||
      typeof record.exp !== "number" ||
      !Number.isInteger(record.exp)
    ) {
      return null;
    }
    if (record.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      uid: record.uid,
      sid: record.sid,
      role: record.role,
      exp: record.exp,
    };
  } catch {
    return null;
  }
}

async function readSessionPayload(c: Context<AppEnv>): Promise<SessionPayload> {
  const header = c.req.header("Authorization");
  if (!header || !header.startsWith("Bearer ")) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  const payload = await verifySessionToken(token, c.env.SESSION_SECRET);
  if (!payload) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  return payload;
}

interface AdminRow {
  id: number;
  username: string;
  nama_display: string;
  role: AdminRole;
  status: AdminStatus;
  active_session_id: string | null;
  /** Last admin request that passed `requireAdmin` (server-side idle timeout). */
  last_active_at: string | null;
}

interface SiswaRow {
  id: number;
  username: string;
  nama_display: string;
  kelas_id: number;
  status: SiswaStatus;
  last_device_fp: string | null;
  active_session_id: string | null;
}

export async function requireAdmin(c: Context<AppEnv>, next: Next): Promise<void> {
  const payload = await readSessionPayload(c);
  if (payload.role !== "ADMIN" && payload.role !== "OWNER") {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  const row = await first<AdminRow>(
    c.env.DB,
    "SELECT id, username, nama_display, role, status, active_session_id, last_active_at FROM admin WHERE id = ?",
    payload.uid,
  );
  if (!row) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  if (row.status !== "AKTIF") {
    throw new WorkerError(
      "SESI_KEDALUARSA",
      "Akun ini dinonaktifkan oleh pemilik. Hubungi pemilik.",
      401,
    );
  }
  if (row.active_session_id === null) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  if (row.active_session_id !== payload.sid) {
    throw new WorkerError("SESI_DIPAKAI_PERANGKAT_LAIN", undefined, 401);
  }
  // Idle timeout is enforced here, not only in the SPA: a stolen token must stop
  // working after ADMIN_IDLE_MINUTES without a request (owner decision 13 Dec 2026).
  const nowMs = Date.now();
  if (row.last_active_at && nowMs - Date.parse(row.last_active_at) > ADMIN_IDLE_MINUTES * 60_000) {
    await c.env.DB.prepare(
      "UPDATE admin SET active_session_id = NULL WHERE id = ? AND active_session_id = ?",
    )
      .bind(row.id, payload.sid)
      .run();
    throw new WorkerError(
      "SESI_KEDALUARSA",
      `Sesi berakhir karena tidak ada aktivitas selama ${ADMIN_IDLE_MINUTES} menit. Silakan masuk kembali.`,
      401,
    );
  }
  // Touch at most once a minute so polling pages (Monitor tiap 15 dtk) do not
  // turn every request into a D1 write.
  if (!row.last_active_at || row.last_active_at < new Date(nowMs - 60_000).toISOString()) {
    await c.env.DB.prepare("UPDATE admin SET last_active_at = ? WHERE id = ?")
      .bind(new Date(nowMs).toISOString(), row.id)
      .run();
  }
  // The owner is not scoped; a guru only sees the classes assigned by the owner.
  const kelasIds =
    row.role === "OWNER"
      ? []
      : (
          await allRows<{ kelas_id: number }>(
            c.env.DB,
            "SELECT kelas_id FROM admin_kelas WHERE admin_id = ? ORDER BY kelas_id ASC",
            row.id,
          )
        ).map((item) => item.kelas_id);
  c.set("admin", {
    id: row.id,
    username: row.username,
    nama_display: row.nama_display,
    role: row.role,
    sid: payload.sid,
    kelas_ids: kelasIds,
  });
  await next();
}

export async function requireSiswa(c: Context<AppEnv>, next: Next): Promise<void> {
  const payload = await readSessionPayload(c);
  if (payload.role !== "SISWA") {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  const row = await first<SiswaRow>(
    c.env.DB,
    "SELECT id, username, nama_display, kelas_id, status, last_device_fp, active_session_id FROM siswa WHERE id = ?",
    payload.uid,
  );
  if (!row) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  if (row.status !== "AKTIF") {
    throw new WorkerError("SESI_KEDALUARSA", "Akunmu tidak aktif.", 401);
  }
  if (row.active_session_id === null) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  if (row.active_session_id !== payload.sid) {
    throw new WorkerError("SESI_DIPAKAI_PERANGKAT_LAIN", undefined, 401);
  }
  c.set("siswa", {
    id: row.id,
    username: row.username,
    nama_display: row.nama_display,
    kelas_id: row.kelas_id,
    status: row.status,
    sid: payload.sid,
    last_device_fp: row.last_device_fp,
  });
  await next();
}

export function isOwner(c: Context<AppEnv>): boolean {
  return c.get("admin").role === "OWNER";
}

export function assertOwner(c: Context<AppEnv>): void {
  if (!isOwner(c)) {
    throw new WorkerError(
      "TIDAK_DIIZINKAN",
      "Hanya pemilik yang dapat melakukan tindakan ini.",
      403,
    );
  }
}

/** `null` means "all classes" (owner); an array is the guru's scope. */
export function kelasScope(c: Context<AppEnv>): number[] | null {
  const admin = c.get("admin");
  return admin.role === "OWNER" ? null : admin.kelas_ids;
}

export function assertKelasScope(c: Context<AppEnv>, kelasIds: number[]): void {
  const scope = kelasScope(c);
  if (scope === null) {
    return;
  }
  if (kelasIds.some((id) => !scope.includes(id))) {
    throw new WorkerError(
      "TIDAK_DIIZINKAN",
      "Kamu hanya bisa mengelola kelas yang ditugaskan pemilik.",
      403,
    );
  }
}

export interface ScopedSiswa {
  id: number;
  username: string;
  kelas_id: number;
  nama_display: string;
  status: SiswaStatus;
}

/** Loads a student and rejects access when a guru is not assigned to its class. */
export async function assertSiswaScope(
  c: Context<AppEnv>,
  siswaId: number,
): Promise<ScopedSiswa> {
  const row = await first<ScopedSiswa>(
    c.env.DB,
    "SELECT id, username, kelas_id, nama_display, status FROM siswa WHERE id = ?",
    siswaId,
  );
  if (!row) {
    throw new WorkerError("VALIDASI_GAGAL", "Siswa tidak ditemukan.", 404);
  }
  assertKelasScope(c, [row.kelas_id]);
  return row;
}

/** Minimal exam shape needed to decide whether a guru may see/operate on it. */
export interface ExamAccessTarget {
  created_by: number;
  kelas_ids: string | number[];
}

function examKelasIds(exam: ExamAccessTarget): number[] {
  return Array.isArray(exam.kelas_ids) ? exam.kelas_ids : parseNumberArray(exam.kelas_ids);
}

/**
 * A guru may see an exam when it targets at least one of their assigned classes,
 * even when the owner created it. The owner sees every exam. This is what makes
 * an exam shared with the subject teacher instead of only its creator.
 */
export function canViewExam(c: Context<AppEnv>, exam: ExamAccessTarget): boolean {
  if (isOwner(c)) {
    return true;
  }
  const admin = c.get("admin");
  if (exam.created_by === admin.id) {
    return true;
  }
  return examKelasIds(exam).some((kelasId) => admin.kelas_ids.includes(kelasId));
}

export function assertExamView(c: Context<AppEnv>, exam: ExamAccessTarget): void {
  if (!canViewExam(c, exam)) {
    throw new WorkerError(
      "TIDAK_DIIZINKAN",
      "Ujian ini bukan untuk kelas yang ditugaskan kepadamu.",
      403,
    );
  }
}

/**
 * Editing/deleting/cancelling an exam is reserved for the owner and for its
 * creator while every target class is still assigned to that creator. A guru
 * may still monitor/print scoped data after a class is revoked, but write
 * control moves to the owner.
 */
export function assertExamManage(c: Context<AppEnv>, exam: ExamAccessTarget): void {
  if (
    canManageExam(c.get("admin"), {
      created_by: exam.created_by,
      kelas_ids: examKelasIds(exam),
    })
  ) {
    return;
  }
  throw new WorkerError(
    "TIDAK_DIIZINKAN",
    "Hanya pemilik atau guru pembuat yang seluruh kelas sasaran ujiannya masih ditugaskan yang bisa mengubah ujian ini.",
    403,
  );
}
