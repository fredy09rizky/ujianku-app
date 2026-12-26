import { ApiError, isErrorCode, type ApiResponse, type ErrorCode } from "@ujianku/shared";
import { API_URL, APP_BUILD, APP_VERSION } from "../config";
import { SecurityError } from "../lib/envelope";
import { syncServerTime } from "../lib/serverTime";

let sessionLostHandler: ((code: ErrorCode) => void) | null = null;
let updateRequiredHandler: (() => void) | null = null;

export function setSessionLostHandler(handler: ((code: ErrorCode) => void) | null): void {
  sessionLostHandler = handler;
}

/** Called when the Worker refuses this build as too old (HTTP 426). */
export function setUpdateRequiredHandler(handler: (() => void) | null): void {
  updateRequiredHandler = handler;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  token?: string | null;
  timeoutMs?: number;
}

type PublicApiPath = "/app/login";
type ProtectedApiPath = Exclude<`/app/${string}`, PublicApiPath>;

function isApiResponse(value: unknown): value is ApiResponse<unknown> {
  return typeof value === "object" && value !== null && "ok" in value;
}

/**
 * Every `/app/*` endpoint except login requires the student's login session.
 * Requiring `token` in the type system for those paths prevents a caller from
 * forgetting the Authorization header and misreading the resulting
 * SESI_KEDALUARSA response as an expired login (the v19 token-check bug).
 */
export function apiRequest<T>(path: PublicApiPath, options?: RequestOptions): Promise<T>;
export function apiRequest<T>(
  path: ProtectedApiPath,
  options: RequestOptions & { token: string },
): Promise<T>;
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  // Build identity enforced by the Worker (`MIN_APP_BUILD`); a missing/older
  // X-App-Build receives HTTP 426 + VERSI_APLIKASI_KEDALUARSA.
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-App-Version": APP_VERSION,
  };
  if (APP_BUILD) {
    headers["X-App-Build"] = APP_BUILD;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError("INTERNAL", "Server tidak merespons. Periksa koneksimu.", 0);
    }
    throw new ApiError("INTERNAL", "Tidak bisa terhubung ke server. Periksa koneksimu.", 0);
  } finally {
    clearTimeout(timeout);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (response.status === 426) {
      updateRequiredHandler?.();
    }
    throw new ApiError("INTERNAL", "Respons server tidak valid.", response.status);
  }
  if (!isApiResponse(payload)) {
    if (response.status === 426) {
      updateRequiredHandler?.();
    }
    throw new ApiError("INTERNAL", "Respons server tidak valid.", response.status);
  }
  syncServerTime(payload.server_time);
  const updateRequired =
    response.status === 426 ||
    (!payload.ok && payload.error.code === "VERSI_APLIKASI_KEDALUARSA");
  if (updateRequired) {
    // The fetch timeout is already cleared above; server_time is synced first.
    updateRequiredHandler?.();
  }
  if (!payload.ok) {
    const code: ErrorCode = isErrorCode(payload.error.code) ? payload.error.code : "INTERNAL";
    if (code === "SESI_KEDALUARSA" || code === "SESI_DIPAKAI_PERANGKAT_LAIN") {
      sessionLostHandler?.(code);
    }
    throw new ApiError(code, payload.error.message, response.status, payload.server_time);
  }
  return payload.data as T;
}

export function describeError(error: unknown): string {
  // SecurityError messages are written for students and ask them to stop and
  // contact the supervisor; replacing them with "try again" hides a failed
  // server-signature/envelope check behind a misleading retry prompt.
  if (error instanceof ApiError || error instanceof SecurityError) {
    return error.message;
  }
  // Never surface raw technical messages (English stack/exception text) in the
  // student UI: PLAN 14.1 #2 requires Indonesian copy everywhere.
  return "Terjadi kesalahan. Coba lagi.";
}
