import { formatWibHuman } from "@ujianku/shared";
import type { EffectiveSesiStatus, FinishMode } from "@ujianku/shared";

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function formatRemaining(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${pad2(minutes)}:${pad2(seconds)}`;
  }
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

/**
 * WIB human timestamp with an explicit zone suffix: "29 Nov 2026, 09.15 WIB".
 * Screens must not print bare WIB times without this label.
 */
export function formatWibLabel(iso: string): string {
  return `${formatWibHuman(iso)} WIB`;
}

export function sessionStatusLabel(status: EffectiveSesiStatus): string {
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

export function finishModeLabel(mode: FinishMode | null): string {
  if (!mode) {
    return "-";
  }
  switch (mode) {
    case "MANUAL":
      return "Manual";
    case "AUTO":
      return "Otomatis";
    case "EXPIRED":
      return "Waktu habis";
    case "LOCKED":
      return "Terkunci";
    case "ADMIN_CANCEL":
      return "Dibatalkan admin";
    default:
      return mode;
  }
}

/** "05 Des 2026, 06.34 WIB" or "-" for a missing timestamp. */
export function formatWibOrDash(iso: string | null): string {
  return iso ? formatWibLabel(iso) : "-";
}
