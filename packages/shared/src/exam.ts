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

/**
 * Effective deadline for a student who starts now. The owner sets a single open
 * and close window; the student's working time is "from start until the window
 * closes", never start + a fixed duration. That keeps every student equal: the
 * deadline is the same wall clock for the whole class regardless of how late
 * each student started.
 */
export function examDeadlineIso(windowEnd: string): string {
  return windowEnd;
}
