import {
  EXAM_PHASE_LABELS,
  type AdminRole,
  type AdminStatus,
  type EffectiveSesiStatus,
  type ExamPhase,
} from "@ujianku/shared";
import { Badge, type BadgeTone } from "./ui";
import { adminRoleLabel, sessionStatusLabel } from "../lib/format";

const phaseTones: Record<ExamPhase, BadgeTone> = {
  DRAF: "neutral",
  BELUM_DIMULAI: "offline",
  BERLANGSUNG: "success",
  BERAKHIR: "warning",
  SELESAI: "primary",
  DIBATALKAN: "danger",
};

/** Primary status badge for an exam: derived phase, never the raw stored status. */
export function ExamPhaseBadge({ fase }: { fase: ExamPhase }) {
  return <Badge tone={phaseTones[fase]}>{EXAM_PHASE_LABELS[fase]}</Badge>;
}

export function RoleBadge({ role }: { role: AdminRole }) {
  return <Badge tone={role === "OWNER" ? "primary" : "neutral"}>{adminRoleLabel(role)}</Badge>;
}

export function AccountStatusBadge({ status }: { status: AdminStatus }) {
  return (
    <Badge tone={status === "AKTIF" ? "success" : "neutral"}>
      {status === "AKTIF" ? "Aktif" : "Nonaktif"}
    </Badge>
  );
}

const sessionTones: Record<EffectiveSesiStatus, BadgeTone> = {
  BELUM_MULAI: "neutral",
  BERJALAN: "success",
  TERPUTUS: "warning",
  TERKUNCI: "danger",
  SELESAI: "primary",
  WAKTU_HABIS: "offline",
  DIBATALKAN: "neutral",
};

export function SessionStatusBadge({ status }: { status: EffectiveSesiStatus }) {
  return <Badge tone={sessionTones[status]}>{sessionStatusLabel(status)}</Badge>;
}
