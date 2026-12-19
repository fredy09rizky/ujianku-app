import type { Context } from "hono";
import type { z } from "zod";
import type { AppEnv } from "../env";
import { WorkerError } from "./errors";

/**
 * Largest JSON body any endpoint accepts. The biggest legitimate payload is a
 * claim/resume with an attestation chain (up to 8 certificates), well below
 * 128 KiB. Cloudflare allows request bodies up to 100 MB, so an unauthenticated
 * caller could otherwise make the isolate buffer and parse a huge body and blow
 * the free-tier CPU budget (audit 19 Dec 2026, W-04).
 */
const MAX_JSON_BODY_BYTES = 131_072;

function firstIssueMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue?.message ?? "Data yang dikirim tidak valid.";
}

async function readLimitedBody(c: Context<AppEnv>): Promise<string> {
  const declared = Number(c.req.header("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_JSON_BODY_BYTES) {
    throw new WorkerError("VALIDASI_GAGAL", "Body terlalu besar.", 413);
  }
  const body = c.req.raw.body;
  if (!body) {
    return "";
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) {
      break;
    }
    total += chunk.value.byteLength;
    if (total > MAX_JSON_BODY_BYTES) {
      await reader.cancel();
      throw new WorkerError("VALIDASI_GAGAL", "Body terlalu besar.", 413);
    }
    chunks.push(chunk.value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export async function parseBody<T extends z.ZodType>(
  c: Context<AppEnv>,
  schema: T,
): Promise<z.infer<T>> {
  const raw = await readLimitedBody(c);
  let payload: unknown;
  try {
    payload = JSON.parse(raw) as unknown;
  } catch {
    throw new WorkerError("VALIDASI_GAGAL", "Body JSON tidak valid.", 400);
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new WorkerError("VALIDASI_GAGAL", firstIssueMessage(parsed.error), 400);
  }
  return parsed.data as z.infer<T>;
}

export function parseQuery<T extends z.ZodType>(c: Context<AppEnv>, schema: T): z.infer<T> {
  const url = new URL(c.req.url);
  const record: Record<string, string> = {};
  for (const [key, value] of url.searchParams) {
    if (value !== "") {
      record[key] = value;
    }
  }
  const parsed = schema.safeParse(record);
  if (!parsed.success) {
    throw new WorkerError("VALIDASI_GAGAL", firstIssueMessage(parsed.error), 400);
  }
  return parsed.data as z.infer<T>;
}

export function parsePositiveId(value: string | undefined, label: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new WorkerError("VALIDASI_GAGAL", `${label} tidak valid.`, 400);
  }
  return parsed;
}
