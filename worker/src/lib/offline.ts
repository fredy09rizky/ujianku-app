import type { EventType } from "@ujianku/shared";

/**
 * Offline handling shared by the CSV recap (B14) and the printed berita acara
 * (B15). Both documents must report the same offline total, so the calculation
 * lives in one place instead of being copied per route.
 */
export interface OfflineEventRow {
  sesi_id: string | null;
  ts: string;
  type: EventType;
  detail: string | null;
}

export interface OfflineEpisode {
  sesi_id: string;
  started_at: string;
  ended_at: string | null;
  seconds: number;
}

/** Reads `duration_sec` out of a client event detail, rejecting junk values. */
export function detailDuration(detail: string | null): number | null {
  if (!detail) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(detail);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const value = record.duration_sec;
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      return Math.round(value);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Pairs OFFLINE_MULAI with OFFLINE_SELESAI per session. A session still offline
 * at `now` counts from its start until `now`, so an unfinished gap is reported
 * instead of silently disappearing.
 */
export function offlineEpisodes(rows: OfflineEventRow[], now: string): OfflineEpisode[] {
  const episodes: OfflineEpisode[] = [];
  const open = new Map<string, string>();
  const nowMs = Date.parse(now);
  for (const row of rows) {
    if (!row.sesi_id) {
      continue;
    }
    if (row.type === "OFFLINE_MULAI") {
      open.set(row.sesi_id, row.ts);
      continue;
    }
    if (row.type !== "OFFLINE_SELESAI") {
      continue;
    }
    const startedAt = open.get(row.sesi_id) ?? row.ts;
    const reported = detailDuration(row.detail);
    const diffMs = Date.parse(row.ts) - Date.parse(startedAt);
    const seconds = reported ?? (Number.isFinite(diffMs) ? Math.max(0, Math.round(diffMs / 1000)) : 0);
    episodes.push({
      sesi_id: row.sesi_id,
      started_at: startedAt,
      ended_at: row.ts,
      seconds,
    });
    open.delete(row.sesi_id);
  }
  for (const [sesiId, startedAt] of open) {
    const diffMs = nowMs - Date.parse(startedAt);
    episodes.push({
      sesi_id: sesiId,
      started_at: startedAt,
      ended_at: null,
      seconds: Number.isFinite(diffMs) ? Math.max(0, Math.round(diffMs / 1000)) : 0,
    });
  }
  return episodes;
}

/** Total offline seconds per session. */
export function offlineTotals(rows: OfflineEventRow[], now: string): Map<string, number> {
  const totals = new Map<string, number>();
  for (const episode of offlineEpisodes(rows, now)) {
    totals.set(episode.sesi_id, (totals.get(episode.sesi_id) ?? 0) + episode.seconds);
  }
  return totals;
}
