import type { UjianStatus } from "./types";

/**
 * Derived exam phase. The stored `ujian.status` is set by the owner, but a
 * window that has not opened yet or has already closed is not the same thing as
 * a draft or a cancelled exam. Every screen (admin list, student list, badge)
 * must derive the phase with this one function so labels never drift.
 */
export type ExamPhase =
  | "DRAF"
  | "BELUM_DIMULAI"
  | "BERLANGSUNG"
  | "BERAKHIR"
  | "SELESAI"
  | "DIBATALKAN";

export const EXAM_PHASE_LABELS: Record<ExamPhase, string> = {
  DRAF: "Draf",
  BELUM_DIMULAI: "Belum dimulai",
  BERLANGSUNG: "Berlangsung",
  BERAKHIR: "Berakhir",
  SELESAI: "Selesai",
  DIBATALKAN: "Dibatalkan",
};

export function examPhase(
  status: UjianStatus,
  windowStart: string,
  windowEnd: string,
  now: string,
): ExamPhase {
  if (status === "DRAF") {
    return "DRAF";
  }
  if (status === "DIBATALKAN") {
    return "DIBATALKAN";
  }
  if (status === "SELESAI") {
    return "SELESAI";
  }
  if (Date.parse(now) < Date.parse(windowStart)) {
    return "BELUM_DIMULAI";
  }
  if (Date.parse(now) > Date.parse(windowEnd)) {
    return "BERAKHIR";
  }
  return "BERLANGSUNG";
}
