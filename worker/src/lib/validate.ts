import type { Context } from "hono";
import type { z } from "zod";
import type { AppEnv } from "../env";
import { WorkerError } from "./errors";

function firstIssueMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue?.message ?? "Data yang dikirim tidak valid.";
}

export async function parseBody<T extends z.ZodType>(
  c: Context<AppEnv>,
  schema: T,
): Promise<z.infer<T>> {
  let payload: unknown;
  try {
    payload = await c.req.json();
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
