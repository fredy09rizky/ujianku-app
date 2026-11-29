import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import { ERROR_HTTP_STATUS, type ErrorCode } from "@ujianku/shared";
import type { AppEnv } from "../env";
import { fail } from "./response";

export class WorkerError extends Error {
  readonly code: ErrorCode;
  readonly status: ContentfulStatusCode;

  constructor(code: ErrorCode, message?: string, status?: ContentfulStatusCode) {
    super(message ?? code);
    this.name = "WorkerError";
    this.code = code;
    this.status = status ?? (ERROR_HTTP_STATUS[code] as ContentfulStatusCode);
  }
}

export function badRequest(message: string): WorkerError {
  return new WorkerError("VALIDASI_GAGAL", message, 400);
}

export function notFound(message = "Data tidak ditemukan."): WorkerError {
  return new WorkerError("VALIDASI_GAGAL", message, 404);
}

function isQuotaError(message: string): boolean {
  const normalized = message.toLowerCase();
  if (!normalized.includes("d1")) {
    return false;
  }
  return (
    normalized.includes("daily") ||
    normalized.includes("quota") ||
    normalized.includes("too many") ||
    (normalized.includes("exceeded") && normalized.includes("limit"))
  );
}

export function failFromError(c: Context<AppEnv>, error: unknown): Response {
  if (error instanceof WorkerError) {
    return fail(c, error.code, error.message, error.status);
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    return fail(c, "VALIDASI_GAGAL", first?.message ?? "Data yang dikirim tidak valid.", 400);
  }
  if (error instanceof SyntaxError) {
    return fail(c, "VALIDASI_GAGAL", "Body JSON tidak valid.", 400);
  }
  const message = error instanceof Error ? error.message : String(error);
  if (isQuotaError(message)) {
    console.error("D1 quota error", message);
    return fail(c, "KUOTA_HARIAN", undefined, 503);
  }
  console.error("Unhandled worker error", error instanceof Error ? error.stack : message);
  return fail(c, "INTERNAL", undefined, 500);
}

export function requireSesiId(value: string | undefined): string {
  if (!value) {
    throw badRequest("Sesi ujian wajib diisi.");
  }
  return value;
}
