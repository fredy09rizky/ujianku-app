import type {
  AdminAccountRow,
  AdminCreateInput,
  AdminSelfPasswordInput,
  AdminUpdateInput,
} from "@ujianku/shared";
import { responseSchemaFor } from "./responseSchemas";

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
      // A hung request used to leave every button spinning forever. A finite
      // timeout turns it into the normal "server unreachable" Indonesian error.
      signal: timeoutSignal(20_000),
    });
  } catch (error) {
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new RequestError("INTERNAL", "Server terlalu lama merespons. Periksa koneksimu lalu coba lagi.", 0);
    }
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
  // Validate the shape before pages consume it. A drifted contract now produces
  // a clear Indonesian error instead of a render crash caught by ErrorBoundary.
  const schema = responseSchemaFor(options.method ?? "GET", path);
  if (schema) {
    const parsed = schema.safeParse(payload.data);
    if (!parsed.success) {
      throw new RequestError(
        "INTERNAL",
        "Data dari server tidak sesuai format. Muat ulang halaman; bila tetap terjadi, laporkan ke pengembang.",
        500,
        serverTime ?? undefined,
      );
    }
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
  return "Terjadi kesalahan. Coba lagi.";
}

async function fetchBlob(path: string): Promise<Blob> {
  const headers: Record<string, string> = {};
  if (currentToken) {
    headers.Authorization = `Bearer ${currentToken}`;
  }
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      headers,
      signal: timeoutSignal(20_000),
    });
  } catch {
    throw new RequestError("INTERNAL", "Tidak bisa mengunduh berkas. Periksa koneksimu.", 0);
  }
  if (!response.ok) {
    let message = "Gagal mengunduh berkas.";
    try {
      const payload: unknown = await response.json();
      if (isEnvelope(payload)) {
        const code = typeof payload.error?.code === "string" ? payload.error.code : "";
        // A download can be the first request that discovers an expired session.
        // Without this the page would keep showing a dead session while every
        // other request redirects to login.
        if (code === "SESI_KEDALUARSA" || code === "SESI_DIPAKAI_PERANGKAT_LAIN") {
          notifyAuthLost(code);
        }
        if (typeof payload.error?.message === "string") {
          message = payload.error.message;
        }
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

const HTML_MIME = "text/html";

// Sandbox flags for the report frame. `allow-same-origin` keeps the frame on the
// admin origin so the wrapper page can call `print()` on it; `allow-modals` lets
// that call reach the browser print dialog. Scripts are intentionally NOT
// allowed, so a future unescaped field cannot run code next to the admin session.
const DOCUMENT_SANDBOX = "allow-same-origin allow-modals";

interface DocumentWrapper {
  iframe: HTMLIFrameElement;
  printButton: HTMLButtonElement;
  status: HTMLParagraphElement;
}

function buildDocumentWrapper(popup: Window): DocumentWrapper {
  const doc = popup.document;
  doc.title = "Berita Acara — UjianKu";

  const style = doc.createElement("style");
  style.textContent = [
    "html, body { margin: 0; padding: 0; background: #FAFAFA; }",
    "body { display: flex; flex-direction: column; min-height: 100vh;",
    "  font-family: Inter, system-ui, sans-serif; color: #0A0A0A; }",
    ".toolbar { display: flex; align-items: center; justify-content: space-between;",
    "  gap: 12px; padding: 12px 16px; background: #FFFFFF; border-bottom: 1px solid #E4E4E7; }",
    ".hint { margin: 0; font-size: 12px; line-height: 1.6; color: #52525B; }",
    ".print { font: inherit; font-size: 13px; font-weight: 600; color: #FFFFFF;",
    "  background: #2563EB; border: 0; border-radius: 8px; padding: 8px 14px; cursor: pointer; }",
    ".print:hover { background: #1D4ED8; }",
    ".print:disabled { background: #A1A1AA; cursor: progress; }",
    ".print:focus-visible { outline: 2px solid #2563EB; outline-offset: 2px; }",
    ".status { margin: 0; padding: 16px; font-size: 13px; color: #52525B; }",
    ".frame { flex: 1 1 auto; width: 100%; min-height: 0; border: 0; background: #FFFFFF; }",
    "@media print {",
    "  .toolbar, .status { display: none; }",
    "  html, body { background: #FFFFFF; }",
    "  .frame { flex: none; height: 100vh; }",
    "}",
  ].join("\n");
  doc.head.appendChild(style);

  const hint = doc.createElement("p");
  hint.className = "hint";
  hint.textContent = "Pratinjau dokumen berita acara.";

  const printButton = doc.createElement("button");
  printButton.type = "button";
  printButton.className = "print";
  printButton.textContent = "Cetak";
  printButton.disabled = true;

  const toolbar = doc.createElement("div");
  toolbar.className = "toolbar";
  toolbar.append(hint, printButton);

  const status = doc.createElement("p");
  status.className = "status";
  status.textContent = "Memuat dokumen…";

  const iframe = doc.createElement("iframe");
  iframe.className = "frame";
  iframe.title = "Dokumen berita acara";
  iframe.setAttribute("sandbox", DOCUMENT_SANDBOX);

  doc.body.replaceChildren(toolbar, status, iframe);

  printButton.addEventListener("click", () => {
    const frameWindow = iframe.contentWindow;
    if (!frameWindow) {
      return;
    }
    frameWindow.focus();
    frameWindow.print();
  });

  return { iframe, printButton, status };
}

/**
 * Releases the blob URL once the report window is gone. `pagehide`/`unload` of
 * the popup fire when the teacher closes it (or navigates inside it), so the
 * polling only exists as a fallback for browsers that block those events; it is
 * bounded in time instead of ticking for the whole admin session.
 */
function revokeWhenClosed(popup: Window, objectUrl: string): void {
  let released = false;
  const revoke = (): void => {
    if (released) {
      return;
    }
    released = true;
    URL.revokeObjectURL(objectUrl);
  };
  popup.addEventListener("pagehide", revoke, { once: true });
  let ticks = 0;
  const timer = window.setInterval(() => {
    ticks += 1;
    if (popup.closed || ticks > 300) {
      window.clearInterval(timer);
      if (popup.closed) {
        revoke();
      }
    }
  }, 1000);
}

/**
 * Owner-only guru account management and the self password change. Keeping the
 * paths here means pages never build `/admin/admins` URLs by hand and the
 * response schemas stay in one place.
 */
export function listAdminAccounts(): Promise<AdminAccountRow[]> {
  return api<AdminAccountRow[]>("/admin/admins");
}

export function createAdminAccount(input: AdminCreateInput): Promise<AdminAccountRow> {
  return api<AdminAccountRow>("/admin/admins", { method: "POST", body: input });
}

export function updateAdminAccount(
  id: number,
  input: AdminUpdateInput,
): Promise<AdminAccountRow> {
  return api<AdminAccountRow>(`/admin/admins/${id}`, { method: "PATCH", body: input });
}

export async function deleteAdminAccount(id: number): Promise<void> {
  await api(`/admin/admins/${id}`, { method: "DELETE" });
}

export function changeOwnPassword(input: AdminSelfPasswordInput): Promise<{ keluar: boolean }> {
  return api<{ keluar: boolean }>("/admin/me/password", { method: "POST", body: input });
}

export async function openHtmlDocument(path: string): Promise<void> {
  // Open the window synchronously so the browser still counts it as user initiated.
  const popup = window.open("", "_blank");
  if (!popup) {
    throw new RequestError(
      "INTERNAL",
      "Jendela baru diblokir browser. Izinkan popup untuk membuka berita acara.",
      0,
    );
  }
  try {
    const wrapper = buildDocumentWrapper(popup);
    // Keep the report in a blob document inside a script-less sandboxed iframe,
    // never in the admin document itself.
    const blob = await fetchBlob(path);
    const objectUrl = URL.createObjectURL(new Blob([blob], { type: HTML_MIME }));
    wrapper.iframe.addEventListener(
      "load",
      () => {
        wrapper.status.remove();
        wrapper.printButton.disabled = false;
      },
      { once: true },
    );
    wrapper.iframe.src = objectUrl;
    // The blob is local, so a load event that never fires is unlikely; enable the
    // button anyway so printing is never permanently blocked.
    window.setTimeout(() => {
      wrapper.printButton.disabled = false;
    }, 2000);
    revokeWhenClosed(popup, objectUrl);
  } catch (error) {
    popup.close();
    throw error;
  }
}

/**
 * `AbortSignal.timeout` is missing in Safari < 16 (audit 13 Dec 2026). Fall back
 * to a controller so an old browser gets the same "slow server" error instead of
 * failing every request with "tidak bisa menghubungi server".
 */
function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  window.setTimeout(() => controller.abort(), ms);
  return controller.signal;
}
