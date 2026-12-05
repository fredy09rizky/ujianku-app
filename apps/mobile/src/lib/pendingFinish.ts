import { ApiError } from "@ujianku/shared";
import { MMKV } from "react-native-mmkv";
import { apiRequest } from "../api/client";

/**
 * N6: a finish that could not reach the server while offline is remembered and
 * replayed on the next launch/reconnect. Without this a grace/auto finish that
 * the student already saw on S8 could still be recorded as EXPIRED by the server.
 */
export interface PendingFinish {
  sesi_id: string;
  mode: "MANUAL" | "AUTO";
  submitted: boolean;
  queued_at: string;
}

const STORAGE_KEY = "pending_finish";

let storage: MMKV | null = null;
try {
  storage = new MMKV({ id: "ujianku-pending" });
} catch {
  storage = null;
}
let memory: PendingFinish | null = null;

function read(): PendingFinish | null {
  if (storage) {
    try {
      const raw = storage.getString(STORAGE_KEY);
      if (!raw) {
        return null;
      }
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        typeof (parsed as PendingFinish).sesi_id === "string" &&
        ((parsed as PendingFinish).mode === "MANUAL" || (parsed as PendingFinish).mode === "AUTO")
      ) {
        return parsed as PendingFinish;
      }
    } catch {
      write(null);
    }
  }
  return memory;
}

function write(value: PendingFinish | null): void {
  memory = value;
  if (storage) {
    try {
      if (value) {
        storage.set(STORAGE_KEY, JSON.stringify(value));
      } else {
        storage.delete(STORAGE_KEY);
      }
    } catch {
      // In-memory fallback is enough for this launch.
    }
  }
}

export function queuePendingFinish(
  sesiId: string,
  mode: "MANUAL" | "AUTO",
  submitted: boolean,
): void {
  write({ sesi_id: sesiId, mode, submitted, queued_at: new Date().toISOString() });
}

export function hasPendingFinish(): boolean {
  return read() !== null;
}

/**
 * Sends the stored finish once. Returns true when the queue is now empty.
 * Network errors keep it for a later attempt; server-side rejections drop it
 * (retrying a locked/expired session cannot succeed without new information).
 */
export async function flushPendingFinish(token: string): Promise<boolean> {
  const pending = read();
  if (!pending) {
    return true;
  }
  try {
    await apiRequest("/app/exam/finish", {
      method: "POST",
      token,
      body: {
        sesi_id: pending.sesi_id,
        mode: pending.mode,
        submitted_detected: pending.submitted,
      },
    });
    write(null);
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status !== 0) {
      write(null);
      return true;
    }
    return false;
  }
}
