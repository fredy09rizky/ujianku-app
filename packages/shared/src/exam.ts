import type { AdminRole, UjianStatus } from "./types";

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

/**
 * An exam's setup (title, subject, classes, form link, schedule) may only be
 * edited while it is still a DRAF. Activating an exam freezes it because
 * students may already be working: a changed form link or a shifted close time
 * mid-exam would disrupt them. A wrong setup is fixed with "Batalkan ujian",
 * not with an edit. Cancelling stays possible in every state.
 */
export function examIsEditable(status: UjianStatus): boolean {
  return status === "DRAF";
}

export interface ExamManageViewer {
  id: number;
  role: AdminRole;
  kelas_ids: ReadonlyArray<number>;
}

export interface ExamManageTarget {
  created_by: number;
  kelas_ids: ReadonlyArray<number>;
}

/**
 * Owner may manage every exam. A guru may manage only an exam they created
 * whose entire target class set is still assigned to them. Losing any target
 * class therefore transfers write control to the owner instead of leaving a
 * stale creator bypass behind.
 */
export function canManageExam(
  viewer: ExamManageViewer,
  exam: ExamManageTarget,
): boolean {
  if (viewer.role === "OWNER") {
    return true;
  }
  if (exam.created_by !== viewer.id || exam.kelas_ids.length === 0) {
    return false;
  }
  const assigned = new Set(viewer.kelas_ids);
  return exam.kelas_ids.every((kelasId) => assigned.has(kelasId));
}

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
