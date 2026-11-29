import type { AdminRole, EffectiveSesiStatus, FinishMode, UjianStatus } from "@ujianku/shared";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function formatDateTime(iso: string | null): string {
  if (!iso) {
    return "-";
  }
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date(iso))
    .replace(".", ":");
}

export function formatDate(iso: string | null): string {
  if (!iso) {
    return "-";
  }
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export function formatClock(seconds: number | null): string {
  if (seconds === null || seconds < 0) {
    return "-";
  }
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function durationText(minutes: number): string {
  return `${minutes} menit`;
}

export function examStatusLabel(status: UjianStatus): string {
  switch (status) {
    case "DRAF":
      return "Draf";
    case "AKTIF":
      return "Aktif";
    case "SELESAI":
      return "Selesai";
    case "DIBATALKAN":
      return "Dibatalkan";
    default:
      return status;
  }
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

/** Admin role label — the enum itself is never shown to the user (PLAN 14.1 #2). */
export function adminRoleLabel(role: AdminRole): string {
  return role === "OWNER" ? "Pemilik" : "Admin";
}

