import { WIB_OFFSET_MINUTES } from "./constants";

const WIB_MS = WIB_OFFSET_MINUTES * 60 * 1000;
const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function parseTimestamp(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid ISO timestamp: ${iso}`);
  }
  return ms;
}

function shifted(iso: string): Date {
  return new Date(parseTimestamp(iso) + WIB_MS);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function addSecondsIso(iso: string, seconds: number): string {
  return new Date(parseTimestamp(iso) + seconds * 1000).toISOString();
}

export function secondsBetween(fromIso: string, toIso: string): number {
  return Math.round((parseTimestamp(toIso) - parseTimestamp(fromIso)) / 1000);
}

export function minIso(a: string, b: string): string {
  return parseTimestamp(a) <= parseTimestamp(b) ? a : b;
}

export function maxIso(a: string, b: string): string {
  return parseTimestamp(a) >= parseTimestamp(b) ? a : b;
}

export function isExpired(iso: string, now = nowIso()): boolean {
  return parseTimestamp(iso) <= parseTimestamp(now);
}

/** WIB human format: "29 Nov 2026, 09.15". */
export function formatWibHuman(iso: string): string {
  const d = shifted(iso);
  const month = MONTHS_SHORT[d.getUTCMonth()] ?? "Jan";
  return `${d.getUTCDate()} ${month} ${d.getUTCFullYear()}, ${pad2(d.getUTCHours())}.${pad2(
    d.getUTCMinutes(),
  )}`;
}

/** WIB date format: "29 Nov 2026". */
export function formatWibDate(iso: string): string {
  const d = shifted(iso);
  const month = MONTHS_SHORT[d.getUTCMonth()] ?? "Jan";
  return `${d.getUTCDate()} ${month} ${d.getUTCFullYear()}`;
}

/** WIB clock format: "09.15" or "09.15.30". */
export function formatWibTime(iso: string, withSeconds = false): string {
  const d = shifted(iso);
  const base = `${pad2(d.getUTCHours())}.${pad2(d.getUTCMinutes())}`;
  return withSeconds ? `${base}.${pad2(d.getUTCSeconds())}` : base;
}

/** CSV-safe WIB format: "2026-11-29 09:15:30". */
export function formatWibCsv(iso: string): string {
  const d = shifted(iso);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(
    d.getUTCHours(),
  )}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

/** Value for <input type="datetime-local"> in WIB: "2026-11-29T09:15". */
export function isoToWibInput(iso: string): string {
  const d = shifted(iso);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(
    d.getUTCHours(),
  )}:${pad2(d.getUTCMinutes())}`;
}

/** Interpret a datetime-local value as WIB and return a UTC ISO string. */
export function wibInputToIso(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) {
    throw new Error("Format tanggal harus YYYY-MM-DDTHH:mm");
  }
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  const ms = Date.parse(`${withSeconds}+07:00`);
  if (Number.isNaN(ms)) {
    throw new Error("Tanggal tidak valid");
  }
  return new Date(ms).toISOString();
}

export interface WibDayRange {
  startIso: string;
  endIso: string;
  dateKey: string;
}

/** UTC range covering "today" in WIB. */
export function wibDayRange(now = new Date()): WibDayRange {
  const shiftedNow = new Date(now.getTime() + WIB_MS);
  const year = shiftedNow.getUTCFullYear();
  const month = shiftedNow.getUTCMonth();
  const day = shiftedNow.getUTCDate();
  const startMs = Date.UTC(year, month, day) - WIB_MS;
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(startMs + 24 * 60 * 60 * 1000).toISOString(),
    dateKey: `${year}-${pad2(month + 1)}-${pad2(day)}`,
  };
}
