import type { D1Database } from "@cloudflare/workers-types";

export type DbValue = string | number | null;

export async function first<T>(
  db: D1Database,
  sql: string,
  ...params: DbValue[]
): Promise<T | null> {
  const row = await db.prepare(sql).bind(...params).first<T>();
  return row ?? null;
}

export async function allRows<T>(
  db: D1Database,
  sql: string,
  ...params: DbValue[]
): Promise<T[]> {
  const result = await db.prepare(sql).bind(...params).all<T>();
  return result.results ?? [];
}

export async function runStatement(
  db: D1Database,
  sql: string,
  ...params: DbValue[]
): Promise<void> {
  await db.prepare(sql).bind(...params).run();
}

export function parseNumberArray(value: string): number[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is number => typeof item === "number" && Number.isInteger(item) && item > 0,
    );
  } catch {
    return [];
  }
}

export function bindMarks(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

export function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Error && error.message.toLowerCase().includes("unique constraint failed");
}

