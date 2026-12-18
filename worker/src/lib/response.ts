import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ApiFail, ApiOk, ErrorCode } from "@ujianku/shared";
import { ERROR_HTTP_STATUS, ERROR_MESSAGES } from "@ujianku/shared";
import type { AppEnv } from "../env";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

export function serverTimeOf(c: Context<AppEnv>): string {
  return c.get("serverTime") ?? new Date().toISOString();
}

export function ok<T>(
  c: Context<AppEnv>,
  data: T,
  status: ContentfulStatusCode = 200,
): Response {
  const payload: ApiOk<T> = {
    ok: true,
    data,
    server_time: serverTimeOf(c),
  };
  return c.json(payload, status, NO_STORE_HEADERS);
}

export function fail(
  c: Context<AppEnv>,
  code: ErrorCode,
  message?: string,
  status?: ContentfulStatusCode,
): Response {
  const payload: ApiFail = {
    ok: false,
    error: {
      code,
      message: message ?? ERROR_MESSAGES[code],
    },
    server_time: serverTimeOf(c),
  };
  return c.json(
    payload,
    status ?? (ERROR_HTTP_STATUS[code] as ContentfulStatusCode),
    NO_STORE_HEADERS,
  );
}
