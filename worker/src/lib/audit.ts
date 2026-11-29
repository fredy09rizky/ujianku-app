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
}

export async function writeEvents(db: D1Database, events: AuditEvent[]): Promise<void> {
  if (events.length === 0) {
    return;
  }
  const fallbackTs = nowIso();
  const statements = events.map((event) =>
    db
      .prepare(
        "INSERT INTO event_log (sesi_id, siswa_id, ujian_id, ts, type, detail) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        event.sesi_id ?? null,
        event.siswa_id ?? null,
        event.ujian_id ?? null,
        event.ts ?? fallbackTs,
        event.type,
        event.detail ? JSON.stringify(event.detail) : null,
      ),
  );
  await db.batch(statements);
}

export async function writeEvent(db: D1Database, event: AuditEvent): Promise<void> {
  await writeEvents(db, [event]);
}
