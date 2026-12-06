import type { SesiAktifInfo, UjianSiswa } from "@ujianku/shared";
import type { BadgeTone } from "../components/Badge";

export type ExamAction = "resume" | "locked";

export interface ExamStatusView {
  /** Stable key, useful as a React key prefix / test hook. */
  key: string;
  label: string;
  tone: BadgeTone;
  detail: string | null;
  /** At most one primary action per card. */
  action: ExamAction | null;
}

/**
 * Badge + single action for one exam, derived from the server contract.
 *
 * The server sends `fase`, `token_siap`, `bisa_claim` and `sudah_selesai` so the
 * client never has to re-derive scheduling (server-authoritative). The active
 * session wins over the phase because it needs "Lanjutkan"/"Buka token cadangan".
 */
export function examStatusView(
  exam: UjianSiswa,
  sesiAktif: SesiAktifInfo | null,
): ExamStatusView {
  const active = sesiAktif && sesiAktif.ujian_id === exam.id ? sesiAktif : null;
  if (active) {
    if (active.status === "TERKUNCI") {
      return {
        key: "locked",
        label: "Terkunci",
        tone: "danger",
        detail: "Masukkan token cadangan dari pengawas untuk melanjutkan.",
        action: "locked",
      };
    }
    return {
      key: "running",
      label: "Sedang dikerjakan",
      tone: "primary",
      detail: "Sesi ujianmu masih berjalan. Lanjutkan dari awal form.",
      action: "resume",
    };
  }

  switch (exam.fase) {
    case "BELUM_DIMULAI":
      return {
        key: "scheduled",
        label: "Belum dimulai",
        tone: "neutral",
        detail: "Ujian terbuka sesuai jadwal.",
        action: null,
      };
    case "BERAKHIR":
      return {
        key: "ended",
        label: "Berakhir",
        tone: "neutral",
        detail: exam.sudah_selesai
          ? "Kamu sudah mengerjakan ujian ini."
          : "Jadwal ujian sudah berakhir.",
        action: null,
      };
    case "DIBATALKAN":
      return {
        key: "cancelled",
        label: "Dibatalkan",
        tone: "neutral",
        detail: "Ujian ini dibatalkan pengawas.",
        action: null,
      };
    case "SELESAI":
      return {
        key: "done",
        label: "Selesai",
        tone: "neutral",
        detail: exam.sudah_selesai ? "Kamu sudah mengerjakan ujian ini." : null,
        action: null,
      };
    case "BERLANGSUNG":
      if (!exam.token_siap) {
        return {
          key: "token-pending",
          label: "Token belum siap",
          tone: "warning",
          detail: "Guru belum membuat token untuk kelasmu.",
          action: null,
        };
      }
      if (exam.sudah_selesai) {
        return {
          key: "submitted",
          label: "Sudah dikerjakan",
          tone: "neutral",
          detail: null,
          action: null,
        };
      }
      if (exam.bisa_claim) {
        const otherSession = sesiAktif !== null && sesiAktif.ujian_id !== exam.id;
        return {
          key: "ready",
          label: "Siap dimulai",
          tone: "success",
          // The token entry lives only once, under the identity card.
          detail: otherSession
            ? "Selesaikan sesi ujian lain yang sedang berjalan dulu."
            : "Masukkan token lewat kolom token di atas.",
          action: null,
        };
      }
      return {
        key: "waiting",
        label: "Ikuti arahan pengawas",
        tone: "warning",
        detail: "Tokenmu sudah dipakai atau ujian sedang diproses pengawas.",
        action: null,
      };
    default:
      return {
        key: "draft",
        label: "Draf",
        tone: "neutral",
        detail: null,
        action: null,
      };
  }
}

/**
 * Countdown target for a card: when the exam opens (not started yet) or when the
 * window closes (running). Server time is the reference; callers format the value.
 */
export function examCountdownTarget(
  exam: UjianSiswa,
): { label: string; targetIso: string } | null {
  if (exam.fase === "BELUM_DIMULAI") {
    return { label: "Dibuka dalam", targetIso: exam.window_start };
  }
  if (exam.fase === "BERLANGSUNG" && !exam.sudah_selesai) {
    return { label: "Berakhir dalam", targetIso: exam.window_end };
  }
  return null;
}
