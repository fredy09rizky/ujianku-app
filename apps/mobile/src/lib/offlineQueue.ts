import type { ClientEventType } from "@ujianku/shared";
import { isClientEventType } from "@ujianku/shared";
import { MMKV } from "react-native-mmkv";

export interface PendingEvent {
  id: string;
  type: ClientEventType;
  ts: string;
  detail?: Record<string, unknown>;
}

const STORAGE_KEY = "pending_events";
const MAX_EVENTS = 50;

let storage: MMKV | null = null;
try {
  storage = new MMKV({ id: "ujianku-events" });
} catch {
  storage = null;
}

let memory: PendingEvent[] = [];

function isPendingEvent(value: unknown): value is PendingEvent {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.type === "string" &&
    isClientEventType(record.type) &&
    typeof record.ts === "string"
  );
}

function read(): PendingEvent[] {
  if (storage) {
    try {
      const raw = storage.getString(STORAGE_KEY);
      if (!raw) {
        return [];
      }
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(isPendingEvent);
      }
    } catch {
      // Corrupt payload: drop it so later reads stop failing on the same data.
      write([]);
      return [];
    }
  }
  return memory;
}

function write(items: PendingEvent[]): void {
  memory = items;
  if (storage) {
    try {
      storage.set(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // The in-memory copy still works for this session.
    }
  }
}

export function enqueueEvent(
  type: ClientEventType,
  detail?: Record<string, unknown>,
): void {
  const items = read();
  items.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    type,
    ts: new Date().toISOString(),
    detail,
  });
  write(items.slice(-MAX_EVENTS));
}

export function pendingEvents(): PendingEvent[] {
  return read();
}

export function drainEvents(limit = MAX_EVENTS): PendingEvent[] {
  return read().slice(0, limit);
}

export function removeEvents(ids: string[]): void {
  if (ids.length === 0) {
    return;
  }
  const remove = new Set(ids);
  write(read().filter((event) => !remove.has(event.id)));
}

export function clearEvents(): void {
  write([]);
}

export function pendingCount(): number {
  return read().length;
}
