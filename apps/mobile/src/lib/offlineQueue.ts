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

/** UUID v4 from CSPRNG bytes, for runtimes without `crypto.randomUUID`. */
function uuidV4FromRandomValues(): string | null {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi.getRandomValues !== "function") {
    return null;
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  const byte6 = bytes[6] ?? 0;
  const byte8 = bytes[8] ?? 0;
  // RFC 4122 version 4 markers.
  bytes[6] = (byte6 & 0x0f) | 0x40;
  bytes[8] = (byte8 & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

/**
 * Globally unique event id. A timestamp-plus-random id could collide when two
 * events were queued in the same millisecond, which made `removeEvents` drop a
 * different event than the one that was actually sent.
 */
function newEventId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  return uuidV4FromRandomValues() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function enqueueEvent(
  type: ClientEventType,
  detail?: Record<string, unknown>,
): void {
  const items = read();
  items.push({
    id: newEventId(),
    type,
    ts: new Date().toISOString(),
    detail,
  });
  write(items.slice(-MAX_EVENTS));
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
