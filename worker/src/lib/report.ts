import type { FinishMode, MonitorSiswaRow, SesiStatus } from "@ujianku/shared";
import { MAX_EXIT_FORCED_DEFAULT } from "@ujianku/shared";

/**
 * One source of truth for the wording used by the CSV recap (B14) and the
 * printed berita acara (B15). The two official documents must never label the
 * same session differently. The lock label shows the configured strike limit
 * (settings are 1-3) instead of a hardcoded "3x".
 */
export function finishModeLabel(
  mode: FinishMode,
  maxExitForced: number = MAX_EXIT_FORCED_DEFAULT,
): string {
  switch (mode) {
    case "MANUAL":
      return "Manual";
    case "AUTO":
      return "Otomatis";
    case "EXPIRED":
      return "Waktu habis";
    case "LOCKED":
      return `Terkunci (keluar ${maxExitForced}x)`;
    case "ADMIN_CANCEL":
      return "Dibatalkan admin";
    default:
      return mode;
  }
}

/** Indonesian label for a session status, used when finish_mode is still NULL. */
export function sessionStatusLabel(status: SesiStatus | "BELUM_MULAI"): string {
  switch (status) {
    case "BELUM_MULAI":
      return "Belum mulai";
    case "BERJALAN":
      return "Berjalan";
    case "TERPUTUS":
      return "Terputus";
    case "TERKUNCI":
      return "Terkunci";
    case "SELESAI":
      return "Selesai";
    case "WAKTU_HABIS":
      return "Waktu habis";
    case "DIBATALKAN":
      return "Dibatalkan";
    default:
      return status;
  }
}

export function modeLabel(row: MonitorSiswaRow, maxExitForced: number): string {
  return row.finish_mode
    ? finishModeLabel(row.finish_mode, maxExitForced)
    : sessionStatusLabel(row.status);
}

/**
 * Effective duration in whole minutes. A running session is clamped to "now" so
 * the printed document never claims more time than has actually passed.
 */
export function effectiveDurationMinutes(
  start: string | null,
  end: string | null,
  now: string,
): string {
  if (!start) {
    return "-";
  }
  const endMs = Math.min(end ? Date.parse(end) : Date.parse(now), Date.parse(now));
  const minutes = Math.max(0, Math.round((endMs - Date.parse(start)) / 60_000));
  return String(minutes);
}
