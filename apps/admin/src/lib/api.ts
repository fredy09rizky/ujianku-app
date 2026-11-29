const BASE_URL: string = import.meta.env.VITE_API_URL ?? "";
const SESSION_KEY = "ujianku.admin.session";

let currentToken: string | null = readStoredToken();

function readStoredToken(): string | null {
  try {
    return window.sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  currentToken = token;
  try {
    if (token) {
      window.sessionStorage.setItem(SESSION_KEY, token);
    } else {
      window.sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Session storage can be unavailable in hardened browsers.
  }
}

export function getSessionToken(): string | null {
  return currentToken;
}

export class RequestError extends Error {
  readonly code: string;
  readonly status: number;
  readonly serverTime: string | undefined;

  constructor(code: string, message: string, status: number, serverTime?: string) {
    super(message);
    this.name = "RequestError";
    this.code = code;
    this.status = status;
    this.serverTime = serverTime;
  }
}

interface EnvelopeShape {
  ok: boolean;
  data?: unknown;
  error?: { code?: unknown; message?: unknown };
  server_time?: unknown;
}

function isEnvelope(value: unknown): value is EnvelopeShape {
  return typeof value === "object" && value !== null && "ok" in value;
}

function notifyAuthLost(code: string): void {
  window.dispatchEvent(new CustomEvent("admin:auth-lost", { detail: { code } }));
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  auth?: boolean;
}

export interface ApiResult<T> {
  data: T;
  serverTime: string | null;
}

async function requestEnvelope(
  path: string,
  options: ApiOptions,
): Promise<{ data: unknown; serverTime: string | null }> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.auth !== false && currentToken) {
    headers.Authorization = `Bearer ${currentToken}`;
  }
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new RequestError("INTERNAL", "Tidak bisa menghubungi server. Periksa koneksimu.", 0);
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new RequestError("INTERNAL", "Respons server tidak valid.", response.status);
  }
  if (!isEnvelope(payload)) {
    throw new RequestError("INTERNAL", "Respons server tidak valid.", response.status);
  }
  const serverTime = typeof payload.server_time === "string" ? payload.server_time : null;
  if (!payload.ok) {
    const code = typeof payload.error?.code === "string" ? payload.error.code : "INTERNAL";
    const message =
      typeof payload.error?.message === "string" ? payload.error.message : "Terjadi kesalahan.";
    if (code === "SESI_KEDALUARSA" || code === "SESI_DIPAKAI_PERANGKAT_LAIN") {
      notifyAuthLost(code);
    }
    throw new RequestError(code, message, response.status, serverTime ?? undefined);
  }
  return { data: payload.data, serverTime };
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const result = await requestEnvelope(path, options);
  return result.data as T;
}

export async function apiWithMeta<T>(path: string, options: ApiOptions = {}): Promise<ApiResult<T>> {
  const result = await requestEnvelope(path, options);
  return { data: result.data as T, serverTime: result.serverTime };
}

export function describeError(error: unknown): string {
  if (error instanceof RequestError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Terjadi kesalahan.";
}

async function fetchBlob(path: string): Promise<Blob> {
  const headers: Record<string, string> = {};
  if (currentToken) {
    headers.Authorization = `Bearer ${currentToken}`;
  }
  const response = await fetch(`${BASE_URL}${path}`, { headers });
  if (!response.ok) {
    let message = "Gagal mengunduh berkas.";
    try {
      const payload: unknown = await response.json();
      if (isEnvelope(payload) && typeof payload.error?.message === "string") {
        message = payload.error.message;
      }
    } catch {
      // Keep the default message.
    }
    throw new RequestError("INTERNAL", message, response.status);
  }
  return response.blob();
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const blob = await fetchBlob(path);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function openHtmlDocument(path: string): Promise<void> {
  const popup = window.open("", "_blank");
  try {
    const blob = await fetchBlob(path);
    const html = await blob.text();
    if (popup) {
      popup.document.open();
      popup.document.write(html);
      popup.document.close();
    } else {
      const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      window.open(url, "_blank");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  } catch (error) {
    popup?.close();
    throw error;
  }
}
