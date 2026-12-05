import type { D1Database } from "@cloudflare/workers-types";
import type { EventType } from "@ujianku/shared";
import { nowIso } from "@ujianku/shared";

export interface AuditEvent {
  sesi_id?: string | null;
  siswa_id?: number | null;
  ujian_id?: number | null;
  type: EventType;
  detail?: Record<string, unknown> | null;
  ts?: string;
  /** Idempotency key for client-reported events (SISA #91). */
  client_event_id?: string | null;
}

function eventStatement(db: D1Database, event: AuditEvent, fallbackTs: string) {
  return db
    .prepare(
      // OR IGNORE + the partial unique index makes a retried client event a
      // no-op instead of a duplicate audit row.
      "INSERT OR IGNORE INTO event_log (sesi_id, siswa_id, ujian_id, ts, type, detail, client_event_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      event.sesi_id ?? null,
      event.siswa_id ?? null,
      event.ujian_id ?? null,
      event.ts ?? fallbackTs,
      event.type,
      event.detail ? JSON.stringify(event.detail) : null,
      event.client_event_id ?? null,
    );
}

/** Inserts server-authored events; returns nothing callers need. */
export async function writeEvents(db: D1Database, events: AuditEvent[]): Promise<void> {
  if (events.length === 0) {
    return;
  }
  const fallbackTs = nowIso();
  await db.batch(events.map((event) => eventStatement(db, event, fallbackTs)));
}

/**
 * Inserts client-reported events and reports which ones were actually stored.
 * A duplicate id returns false, so the caller must not count it as an exit
 * strike or write any side effect for it.
 */
export async function writeClientEvents(
  db: D1Database,
  events: AuditEvent[],
): Promise<boolean[]> {
  if (events.length === 0) {
    return [];
  }
  const fallbackTs = nowIso();
  const results = await db.batch(events.map((event) => eventStatement(db, event, fallbackTs)));
  return results.map((result) => (result.meta.changes ?? 0) > 0);
}

export async function writeEvent(db: D1Database, event: AuditEvent): Promise<void> {
  await writeEvents(db, [event]);
}
