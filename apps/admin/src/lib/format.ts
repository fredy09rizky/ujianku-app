import type { AdminRole, EffectiveSesiStatus } from "@ujianku/shared";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * "08 Des 2026, 06:30". Built from parts so the hour/minute separator does not
 * depend on the locale's punctuation (id-ID renders "06.30", which a naive
 * `.replace(".", ":")` would break on any other dotted part).
 */
export function formatDateTime(iso: string | null): string {
  if (!iso) {
    return "-";
  }
  const parts = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("day")} ${part("month")} ${part("year")}, ${part("hour")}:${part("minute")}`;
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
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const pad = (value: number): string => String(value).padStart(2, "0");
  // A 2-hour countdown must not read "120:00" (audit 13 Dec 2026).
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`;
}

/**
 * Informational length of an exam window. The student's deadline is always the
 * window close, so this is derived only to help the teacher sanity-check the
 * schedule — it is never sent to the server.
 */
export function formatWindowLength(startIso: string, endIso: string): string | null {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return null;
  }
  const minutes = Math.round((end - start) / 60_000);
  if (minutes < 60) {
    return `${minutes} menit`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} jam` : `${hours} jam ${rest} menit`;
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

/** Account type shown to humans. The enum itself is never displayed. */
export function adminRoleLabel(role: AdminRole): string {
  return role === "OWNER" ? "Pemilik" : "Guru";
}
