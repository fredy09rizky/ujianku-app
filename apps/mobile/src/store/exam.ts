import { create } from "zustand";
import type {
  ClaimData,
  ClaimUjianMeta,
  FinishData,
  HeartbeatData,
  SesiStatus,
  UnlockData,
} from "@ujianku/shared";
import { clearEvents, setActiveSession } from "../lib/offlineQueue";

interface ExamState {
  pendingToken: string | null;
  sesiId: string | null;
  tokenId: number | null;
  ujian: ClaimUjianMeta | null;
  link: string | null;
  startedAt: string | null;
  endsAt: string | null;
  heartbeatSec: number;
  offlineToleranceSec: number;
  graceSubmitSec: number;
  maxExitForced: number;
  status: SesiStatus | null;
  extraTimeSec: number;
  exitForcedCount: number;
  submittedDetected: boolean;
  finishedAt: string | null;
  setPendingToken: (token: string | null) => void;
  startClaim: (data: ClaimData, link: string) => void;
  setStatus: (status: SesiStatus) => void;
  setSubmittedDetected: (value: boolean) => void;
  applyHeartbeat: (data: HeartbeatData) => void;
  applyFinish: (data: FinishData) => void;
  applyUnlock: (data: UnlockData) => void;
  clear: () => void;
}

const EMPTY = {
  pendingToken: null,
  sesiId: null,
  tokenId: null,
  ujian: null,
  link: null,
  startedAt: null,
  endsAt: null,
  heartbeatSec: 90,
  offlineToleranceSec: 300,
  graceSubmitSec: 120,
  maxExitForced: 3,
  status: null,
  extraTimeSec: 0,
  exitForcedCount: 0,
  submittedDetected: false,
  finishedAt: null,
} as const;

export const useExamStore = create<ExamState>()((set) => ({
  ...EMPTY,

  setPendingToken: (token) => set({ pendingToken: token }),

  startClaim: (data, link) => {
    // Bind the offline queue to this session before any event can be enqueued.
    setActiveSession(data.sesi_id);
    set({
      sesiId: data.sesi_id,
      tokenId: data.token_id,
      ujian: data.ujian,
      link,
      startedAt: data.started_at,
      endsAt: data.ends_at,
      heartbeatSec: data.heartbeat_sec,
      offlineToleranceSec: data.offline_tolerance_sec,
      graceSubmitSec: data.grace_submit_sec,
      maxExitForced: data.max_exit_forced,
      status: "BERJALAN",
      extraTimeSec: 0,
      exitForcedCount: 0,
      submittedDetected: false,
      finishedAt: null,
    });
  },

  setStatus: (status) => set({ status }),

  setSubmittedDetected: (value) => set({ submittedDetected: value }),

  applyHeartbeat: (data) =>
    set((state) => ({
      status: data.status,
      // Never clobber the cached deadline with null: the countdown effect stops
      // when endsAt becomes null and the timer would freeze on screen.
      endsAt: data.ends_at ?? state.endsAt,
      extraTimeSec: data.extra_time_sec,
      exitForcedCount: data.exit_forced_count,
      submittedDetected: data.submitted_detected,
      finishedAt: data.finished_at ?? state.finishedAt,
    })),

  applyFinish: (data) =>
    set({
      status: data.status,
      submittedDetected: data.submitted_detected,
      finishedAt: data.finished_at,
    }),

  applyUnlock: (data) =>
    set({
      status: data.status,
      endsAt: data.ends_at,
      exitForcedCount: data.exit_forced_count,
    }),

  clear: () => {
    setActiveSession(null);
    clearEvents();
    set({ ...EMPTY });
  },
}));
