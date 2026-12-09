import type { D1Database } from "@cloudflare/workers-types";
import {
  DEFAULT_SETTINGS,
  DEVICE_CHECK_MODES,
  MAX_BACKUP_TOKEN_MAX,
  MAX_BACKUP_TOKEN_MIN,
  MAX_EXIT_FORCED_MAX,
  MAX_EXIT_FORCED_MIN,
  type AppSettings,
  type DeviceCheckMode,
} from "@ujianku/shared";
import { allRows } from "./db";

function parseNumber(value: string, fallback: number): number {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.round(value), min), max);
}

function isDeviceCheckMode(value: unknown): value is DeviceCheckMode {
  return typeof value === "string" && (DEVICE_CHECK_MODES as readonly string[]).includes(value);
}

function parseDeviceCheckMode(value: string, fallback: DeviceCheckMode): DeviceCheckMode {
  try {
    const parsed: unknown = JSON.parse(value);
    return isDeviceCheckMode(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export async function loadSettings(db: D1Database): Promise<AppSettings> {
  const rows = await allRows<{ key: string; value: string }>(db, "SELECT key, value FROM settings");
  const settings: AppSettings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    switch (row.key) {
      case "heartbeat_sec":
        settings.heartbeat_sec = parseNumber(row.value, DEFAULT_SETTINGS.heartbeat_sec);
        break;
      case "offline_tolerance_sec":
        settings.offline_tolerance_sec = parseNumber(
          row.value,
          DEFAULT_SETTINGS.offline_tolerance_sec,
        );
        break;
      case "grace_submit_sec":
        settings.grace_submit_sec = parseNumber(row.value, DEFAULT_SETTINGS.grace_submit_sec);
        break;
      case "max_exit_forced":
        settings.max_exit_forced = parseNumber(row.value, DEFAULT_SETTINGS.max_exit_forced);
        break;
      // The active device policy. The legacy strict_* rows were removed from the
      // contract and DB in migration 0009 (DECISIONS 2026-12-09).
      case "device_check_mode":
        settings.device_check_mode = parseDeviceCheckMode(
          row.value,
          DEFAULT_SETTINGS.device_check_mode,
        );
        break;
      case "min_battery_to_start":
        settings.min_battery_to_start = parseNumber(
          row.value,
          DEFAULT_SETTINGS.min_battery_to_start,
        );
        break;
      case "max_backup_token_per_sesi":
        settings.max_backup_token_per_sesi = parseNumber(
          row.value,
          DEFAULT_SETTINGS.max_backup_token_per_sesi,
        );
        break;
      default:
        break;
    }
  }
  // A row written by an older release (or edited in the D1 console) must never
  // make the exam unfair: both limits are pinned to their supported range.
  settings.max_exit_forced = clamp(
    settings.max_exit_forced,
    MAX_EXIT_FORCED_MIN,
    MAX_EXIT_FORCED_MAX,
  );
  settings.max_backup_token_per_sesi = clamp(
    settings.max_backup_token_per_sesi,
    MAX_BACKUP_TOKEN_MIN,
    MAX_BACKUP_TOKEN_MAX,
  );
  return settings;
}

export async function saveSettings(
  db: D1Database,
  updates: Partial<AppSettings>,
): Promise<AppSettings> {
  const keys = Object.keys(updates) as (keyof AppSettings)[];
  if (keys.length > 0) {
    const statements = keys.map((key) =>
      db
        .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(key, JSON.stringify(updates[key])),
    );
    await db.batch(statements);
  }
  return loadSettings(db);
}
