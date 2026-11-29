import type { Context, Next } from "hono";
import type { AdminRole, Role, SessionPayload, SiswaStatus } from "@ujianku/shared";
import { ADMIN_SESSION_HOURS, STUDENT_SESSION_HOURS } from "@ujianku/shared";
import type { AppEnv } from "../env";
import { first } from "./db";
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
  active_session_id: string | null;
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
    "SELECT id, username, nama_display, role, active_session_id FROM admin WHERE id = ?",
    payload.uid,
  );
  if (!row) {
    throw new WorkerError("SESI_KEDALUARSA", undefined, 401);
  }
  if (row.active_session_id !== payload.sid) {
    throw new WorkerError("SESI_DIPAKAI_PERANGKAT_LAIN", undefined, 401);
  }
  c.set("admin", {
    id: row.id,
    username: row.username,
    nama_display: row.nama_display,
    role: row.role,
    sid: payload.sid,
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

export function assertOwner(c: Context<AppEnv>): void {
  if (c.get("admin").role !== "OWNER") {
    throw new WorkerError(
      "VALIDASI_GAGAL",
      "Hanya pemilik yang dapat mengelola akun admin.",
      403,
    );
  }
}
