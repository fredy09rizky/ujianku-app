import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewNavigation } from "react-native-webview";
import { useKeepAwake } from "expo-keep-awake";
import * as ScreenCapture from "expo-screen-capture";
import * as ScreenOrientation from "expo-screen-orientation";
import { NavigationBar } from "expo-navigation-bar";
import * as Brightness from "expo-brightness";
import * as Battery from "expo-battery";
import NetInfo from "@react-native-community/netinfo";
import {
  ApiError,
  HEARTBEAT_JITTER,
  POPUP_COPY,
  WARNING_BUTTON_LOCK_SEC,
  WARNING_POPUP_SEC,
} from "@ujianku/shared";
import type { FinishData, HeartbeatData, SesiStatus, WindowState } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { serverNowMs } from "../src/lib/serverTime";
import { enqueueEvent, drainEvents, removeEvents } from "../src/lib/offlineQueue";
import { queuePendingFinish } from "../src/lib/pendingFinish";
import { getUjiankuCore } from "../src/lib/native";
import {
  isKioskActive,
  releaseKiosk,
  requestKiosk,
  setKeepScreenOn,
} from "../src/lib/kiosk";
import {
  classifyWindow,
  FLOATING_BLOCK_MS,
  FLOATING_STRIKE_MS,
  subscribeWindowGuard,
  type WindowSnapshot,
} from "../src/lib/windowGuard";
import { startExamLockdown, stopExamLockdown } from "../src/lib/examGuard";
import { formatRemaining, formatWibTime } from "../src/lib/format";
import { colors, fonts, radius, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Popup } from "../src/components/Popup";
import { BrightnessSlider } from "../src/components/BrightnessSlider";
import { useToast } from "../src/components/Toast";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

const KNOWN_FORM_HOSTS = [
  "docs.google.com",
  "forms.gle",
  "accounts.google.com",
  "google.com",
  "googleusercontent.com",
  "forms.office.com",
  "forms.microsoft.com",
  "login.microsoftonline.com",
  "login.live.com",
  "office.com",
  "microsoft.com",
];

function isActiveStatus(status: SesiStatus | null): boolean {
  return status === "BERJALAN" || status === "TERPUTUS";
}

/** Student-safe Indonesian message for a WebView load failure (never raw EN). */
function webviewLoadMessage(description: string): string {
  const detail = description.toLowerCase();
  if (detail.includes("ssl") || detail.includes("certificate") || detail.includes("cert")) {
    return "Koneksi ke halaman form tidak aman. Periksa jaringan lalu coba lagi.";
  }
  return "Halaman form gagal dimuat. Periksa koneksi lalu coba lagi.";
}

/** HTTP failures (e.g. 403 from the form provider) use the status as context. */
function webviewHttpMessage(status: number): string {
  return `Form menolak dibuka (kode ${status}). Hubungi pengawas.`;
}

function hostOf(url: string): string | null {
  const match = url.match(/^https?:\/\/([^/:?#]+)/i);
  return match?.[1]?.toLowerCase() ?? null;
}

/** How often the native screen-pin state is polled while the exam is in front. */
const KIOSK_POLL_MS = 2000;
/** The system pin dialog steals window focus; this is how long that is ignored. */
const PIN_DIALOG_EXEMPT_MS = 12_000;
/** Delay before asking Android to pin again, so the system dialog cannot loop. */
const REPIN_COOLDOWN_MS = 2000;
/** Cooldown before retrying when the device refuses screen pinning at all. */
const REPIN_NOT_SUPPORTED_COOLDOWN_MS = 60_000;
/** Window in which the two exit detectors must not charge the same absence twice. */
const EXIT_CHARGE_DEDUPE_MS = 6000;
/** Time budget for the network-panel detour before we give up and resume. */
const NET_PANEL_TIMEOUT_MS = 120_000;
/** A phone call (ringing or answered) is a legitimate interruption, never a strike. */
const CALL_EXEMPT_MS = 180_000;
/** Lockout after a form reload so the button cannot be tapped repeatedly. */
const REFRESH_COOLDOWN_SEC = 10;

const DETECT_JS = `(function(){try{var text=(document.body&&document.body.innerText||"").toLowerCase();if(text.indexOf("response has been recorded")>=0||text.indexOf("jawaban anda telah direkam")>=0||text.indexOf("tanggapan anda telah direkam")>=0){window.ReactNativeWebView.postMessage(JSON.stringify({type:"SUBMITTED"}));}}catch(e){}})();true;`;

const HARDEN_JS = `(function(){try{var style=document.createElement("style");style.innerHTML="*{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}";document.head&&document.head.appendChild(style);}catch(e){}})();true;`;

export default function ExamPage() {
  useKeepAwake();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.token);
  const link = useExamStore((state) => state.link);
  const sesiId = useExamStore((state) => state.sesiId);
  const ujian = useExamStore((state) => state.ujian);
  const endsAt = useExamStore((state) => state.endsAt);
  const offlineToleranceSec = useExamStore((state) => state.offlineToleranceSec);
  const graceSubmitSec = useExamStore((state) => state.graceSubmitSec);
  const submittedDetected = useExamStore((state) => state.submittedDetected);
  const status = useExamStore((state) => state.status);
  const maxExitForced = useExamStore((state) => state.maxExitForced);

  const [remaining, setRemaining] = useState(0);
  const [battery, setBattery] = useState<number | null>(null);
  const [online, setOnline] = useState(true);
  const [offlineVisible, setOfflineVisible] = useState(false);
  const [retrySeconds, setRetrySeconds] = useState(5);
  const [brightness, setBrightness] = useState(0.7);
  const [warningOpen, setWarningOpen] = useState(false);
  const [warningSecondsLeft, setWarningSecondsLeft] = useState(0);
  const [finishOpen, setFinishOpen] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [forcedOpen, setForcedOpen] = useState(false);
  const [forcedCount, setForcedCount] = useState(0);
  // The forced-exit popup becomes the lock explanation when the strike that
  // locked the session is the one currently being announced.
  const [forcedLocked, setForcedLocked] = useState(false);
  const [graceOpen, setGraceOpen] = useState(false);
  const [graceRemaining, setGraceRemaining] = useState(0);
  const [timeUpOpen, setTimeUpOpen] = useState(false);
  const [webviewError, setWebviewError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(submittedDetected);
  const [kioskPinned, setKioskPinned] = useState(false);
  const [networkPanelOpen, setNetworkPanelOpen] = useState(false);
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [refreshOpen, setRefreshOpen] = useState(false);
  const [refreshCooldown, setRefreshCooldown] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [netType, setNetType] = useState<string | null>(null);
  // Set while the form area is covered because the window is not a single screen.
  const [windowBlocked, setWindowBlocked] = useState<"SPLIT" | "FLOATING" | null>(null);
  // Last observed phone call, so returning from a call is never charged as an exit.
  const lastCallAtRef = useRef(0);

  const webviewRef = useRef<ComponentRef<typeof WebView> | null>(null);
  const mountedRef = useRef(true);
  const heartbeatBusyRef = useRef(false);
  const finishingRef = useRef(false);
  const expiredRef = useRef(false);
  const warningShownRef = useRef(false);
  const backgroundAtRef = useRef<number | null>(null);
  // Latest classification of the device window. SAFE while the native window
  // guard is unavailable, so a missing bridge can never block the form.
  const windowStateRef = useRef<WindowState>("SAFE");
  // Mirror of `windowBlocked` for callbacks that must not re-create on UI changes.
  const windowBlockedRef = useRef<"SPLIT" | "FLOATING" | null>(null);
  // When the current FLOATING episode started (null outside an episode).
  const floatingSinceRef = useRef<number | null>(null);
  // One MULTI_WINDOW report per episode: SPLIT at once, FLOATING after 10 s.
  const splitReportedRef = useRef(false);
  const floatingReportedRef = useRef(false);
  // Last exit-forced count the server returned in this screen. null until the
  // first heartbeat, so resuming an already-punished session does not warn.
  const lastExitCountRef = useRef<number | null>(null);
  // True while a lock caused by a NEW strike is waiting for the forced-exit
  // popup to be acknowledged; the status effect must not skip the explanation.
  const lockedAfterWarningRef = useRef(false);
  const floatingBlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const floatingStrikeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // One-shot heartbeat retry used while a floating strike is being reported.
  const floatingRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The lock-task confirmation dialog steals window focus for a moment; that must
  // never be classified as a floating app. Each pin request sets this window.
  const pinDialogExemptUntilRef = useRef(0);
  // Set by the kiosk poll effect, so a window/focus change can trigger an instant
  // pin re-check instead of waiting for the next poll.
  const kioskCheckNowRef = useRef<() => void>(() => undefined);
  // True while one of the in-app popups is open. A React Native Modal is a
  // separate dialog window, so the activity loses window focus while it is up;
  // that must never be classified as a floating app (false strike).
  const dialogOpenRef = useRef(false);
  const submissionStartedRef = useRef(false);
  const offlineStartRef = useRef<string | null>(null);
  const onlineRef = useRef(true);
  const graceOpenRef = useRef(false);
  const graceEndsAtRef = useRef(0);
  const graceStartedAtRef = useRef(0);
  const graceReportedRef = useRef(false);
  const previousExtraRef = useRef(0);
  const batteryWarnedRef = useRef<Set<number>>(new Set());
  // Last known screen-pin state, so an unpin is detected on the transition itself.
  const kioskPinnedRef = useRef(false);
  // True once we have ever observed a pinned screen; without it the very first
  // pin (system dialog) would be mislabelled as a re-pin.
  const kioskPinObservedRef = useRef(false);
  // Cooldown keeps the re-pin request from looping the Android system dialog.
  const repinCooldownUntilRef = useRef(0);
  // Consecutive failed re-pins, used to grow the cooldown backoff.
  const repinFailuresRef = useRef(0);
  // Timestamp of the last reported exit strike. Both exit detectors (the instant
  // unpin watchdog and the 5 s AppState rule) can observe the same absence, so
  // this keeps one absence from charging two strikes.
  const lastExitChargeAtRef = useRef(0);
  // Which detector charged the last strike. Both detectors can observe the same
  // absence, so only the *other* one is deduped; a deliberate second unpin inside
  // the dedupe window must still count (found on device, 4 Dec 2026).
  const lastChargeSourceRef = useRef<"none" | "appstate" | "watchdog">("none");
  // Pin state right before the app went to the background, so an unpin performed
  // while the system UI (recents/unpin confirmation) was in front is still counted
  // even when the student comes back in under five seconds.
  const pinnedAtBackgroundRef = useRef(false);
  // True when the native module reported that the student actually left the
  // activity (home/recents). A passively backgrounded app (notification shade,
  // screen off) must not turn into an unpin strike on devices that drop the pin.
  const leftActivityRef = useRef(false);
  // True while the student is deliberately in the system network panel (bug #3).
  const netPanelRef = useRef(false);
  const netPanelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Time when the form reload may be used again (0 = ready). A ref, not state,
  // so a double tap in the same tick cannot slip past the cooldown check.
  const refreshCooldownUntilRef = useRef(0);
  // The network-panel budget can expire while the student is still in Settings.
  // That one return must not be charged as an exit: the absence started as a
  // sanctioned network detour, not as an attempt to leave the exam.
  const suppressReturnStrikeRef = useRef(false);
  // The form's first page load must not be mistaken for a submission redirect.
  const formLoadedRef = useRef(false);
  // A system permission dialog (screenshot listener) is not an attempt to leave
  // the exam. Remember it so the AppState detector does not charge a strike.
  const permissionPromptRef = useRef(false);
  const permissionDetourRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
      return;
    }
    if (!sesiId || !link) {
      router.replace("/beranda");
    }
  }, [token, sesiId, link, router]);

  useEffect(() => {
    // Do not skip the forced-exit explanation when this lock was just caused by
    // a new strike; the popup button opens the backup-token screen instead.
    if (status === "TERKUNCI" && !lockedAfterWarningRef.current) {
      router.replace("/terkunci");
    }
  }, [status, router]);

  /**
   * True while a system prompt/detour or an in-app popup could legitimately take
   * the window focus: the screenshot permission dialog, the network panel, the
   * Android pin confirmation dialog, or any React Native Modal. None of these
   * may be reported as a floating app.
   */
  const isWindowGuardExempt = useCallback((): boolean => {
    return (
      dialogOpenRef.current ||
      permissionPromptRef.current ||
      permissionDetourRef.current ||
      netPanelRef.current ||
      Date.now() < pinDialogExemptUntilRef.current
    );
  }, []);

  const sendHeartbeat = useCallback(async (): Promise<HeartbeatData | null> => {
    if (heartbeatBusyRef.current || finishingRef.current) {
      return null;
    }
    const state = useExamStore.getState();
    if (!state.sesiId || !token) {
      return null;
    }
    heartbeatBusyRef.current = true;
    const pending = drainEvents(50, state.sesiId);
    try {
      const data = await apiRequest<HeartbeatData>("/app/heartbeat", {
        method: "POST",
        token,
        body: {
          sesi_id: state.sesiId,
          events: pending.map((event) => ({
            id: event.id,
            type: event.type,
            ts: event.ts,
            detail: event.detail,
          })),
          client_time: new Date().toISOString(),
          submitted_detected: state.submittedDetected,
          // The server treats SPLIT as an immediate lock (owner policy); it also
          // audits the reported mode so a client event cannot be missing.
          window_state: windowStateRef.current,
        },
      });
      // K4: when the server's abuse cap refused to store the batch it reports
      // `dropped_events`; those events must stay queued instead of being lost.
      if ((data.dropped_events ?? 0) === 0) {
        removeEvents(pending.map((event) => event.id));
      }
      if (!mountedRef.current) {
        return data;
      }
      // Every NEW exit strike must be visible to the student. Leaving the app,
      // losing the screen pin, and a floating app that survived 10 s all raise
      // the server counter (PLAN 18.1); the floating path used to raise it
      // silently and could land the student on the locked screen with no notice.
      const previousExitCount = lastExitCountRef.current;
      lastExitCountRef.current = data.exit_forced_count;
      const newExitStrike =
        previousExitCount !== null && data.exit_forced_count > previousExitCount;
      if (newExitStrike) {
        const lockingStrike = data.status === "TERKUNCI";
        if (lockingStrike) {
          lockedAfterWarningRef.current = true;
        }
        setForcedCount(data.exit_forced_count);
        setForcedLocked(lockingStrike);
        setForcedOpen(true);
      }
      useExamStore.getState().applyHeartbeat(data);
      // Extra time can move the deadline past the moment that had already been
      // treated as "time up"; without this reset the auto-close would never run
      // again for this session.
      if (data.ends_at && data.status === "BERJALAN") {
        const extended =
          !state.endsAt || Date.parse(data.ends_at) > Date.parse(state.endsAt);
        if (extended) {
          expiredRef.current = false;
          warningShownRef.current = false;
        }
      }
      if (data.ends_at) {
        const left = Math.max(
          0,
          Math.round((Date.parse(data.ends_at) - serverNowMs()) / 1000),
        );
        setRemaining(left);
      }
      // Clock tampering is reported by the SERVER: the heartbeat request carries
      // client_time and the worker records a throttled CLOCK_TAMPER event from it.
      // Reporting it here too would duplicate the same finding in the audit log
      // and in the berita acara (audit #88).
      if (data.extra_time_sec > previousExtraRef.current) {
        toast.show(POPUP_COPY.extraTime(Math.round(data.extra_time_sec / 60)), "success");
        previousExtraRef.current = data.extra_time_sec;
      }
      if (data.status === "TERKUNCI") {
        if (!lockedAfterWarningRef.current) {
          router.replace("/terkunci");
        }
      } else if (data.status === "DIBATALKAN") {
        // Admin cancelled the exam: stop the WebView/timer instead of letting the
        // student keep working until they press Selesai themselves.
        router.replace({
          pathname: "/selesai",
          params: {
            status: "DIBATALKAN",
            mode: "ADMIN_CANCEL",
            submitted: data.submitted_detected ? "1" : "0",
            finished: data.finished_at ?? "",
          },
        });
      } else if (data.status === "SELESAI" || data.status === "WAKTU_HABIS") {
        router.replace({
          pathname: "/selesai",
          params: {
            status: data.status,
            submitted: data.submitted_detected ? "1" : "0",
            mode: data.status === "SELESAI" ? "AUTO" : "EXPIRED",
            finished: data.finished_at ?? "",
          },
        });
      }
      return data;
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === "SESI_KEDALUARSA" || error.code === "SESI_DIPAKAI_PERANGKAT_LAIN")
      ) {
        // client.ts already cleared the session and set the explanatory message
        // through the single session-lost handler. A local logout() here would
        // overwrite that message with null (audit #89).
        router.replace("/login");
      }
      return null;
    } finally {
      heartbeatBusyRef.current = false;
    }
  }, [token, router, toast]);

  /**
   * "Periksa koneksi" on the offline overlay. A silent heartbeat left the student
   * wondering whether the button did anything, so report the outcome explicitly.
   */
  const checkConnection = async (): Promise<void> => {
    if (checkingConnection) {
      return;
    }
    setCheckingConnection(true);
    try {
      const data = await sendHeartbeat();
      if (!data) {
        toast.show(
          "Masih belum tersambung. Periksa Wi-Fi atau data seluler lewat tombol Jaringan, lalu coba lagi.",
          "error",
        );
      }
    } finally {
      setCheckingConnection(false);
    }
  };

  /**
   * "Muat ulang" on the exam screen: last-resort reload of the form page. It asks
   * first because unsubmitted answers in the form may be lost, then locks the
   * button for 10 seconds so a student cannot spam the reload.
   */
  const reloadForm = useCallback((): void => {
    setRefreshOpen(false);
    if (Date.now() < refreshCooldownUntilRef.current) {
      return;
    }
    refreshCooldownUntilRef.current = Date.now() + REFRESH_COOLDOWN_SEC * 1000;
    setRefreshCooldown(REFRESH_COOLDOWN_SEC);
    setWebviewError(null);
    webviewRef.current?.reload();
  }, []);

  // One-second ticker for the reload lockout label; stops at zero.
  useEffect(() => {
    if (refreshCooldown <= 0) {
      return;
    }
    const timer = setTimeout(() => setRefreshCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [refreshCooldown]);

  const finishExam = useCallback(
    async (mode: "MANUAL" | "AUTO", submittedValue: boolean): Promise<void> => {
      if (finishingRef.current) {
        return;
      }
      // Owner policy: a MANUAL finish is refused while the exam screen is not a
      // single full screen. AUTO finishes are triggered by the clock or the grace
      // window, not by the student, so they must never get stuck behind a cover.
      if (
        mode === "MANUAL" &&
        (windowBlockedRef.current !== null ||
          (windowStateRef.current !== "SAFE" && !isWindowGuardExempt()))
      ) {
        setFinishOpen(false);
        toast.show(POPUP_COPY.windowGuard.finishBlocked, "error");
        return;
      }
      const state = useExamStore.getState();
      if (!state.sesiId || !token) {
        return;
      }
      finishingRef.current = true;
      setFinishing(true);
      try {
        const pending = drainEvents(50, state.sesiId);
        if (pending.length > 0) {
          try {
            const flushed = await apiRequest<HeartbeatData>("/app/event", {
              method: "POST",
              token,
              body: {
                sesi_id: state.sesiId,
                events: pending.map((event) => ({
                  id: event.id,
                  type: event.type,
                  ts: event.ts,
                  detail: event.detail,
                })),
                submitted_detected: state.submittedDetected,
              },
            });
            // K4: keep the queue when the server reported dropped events.
            if ((flushed.dropped_events ?? 0) === 0) {
              removeEvents(pending.map((event) => event.id));
            }
          } catch {
            // Keep the queue; the finish call below still decides the session status.
          }
        }
        const data = await apiRequest<FinishData>("/app/exam/finish", {
          method: "POST",
          token,
          body: {
            sesi_id: state.sesiId,
            mode,
            submitted_detected: submittedValue,
            window_state: windowStateRef.current,
          },
        });
        useExamStore.getState().applyFinish(data);
        router.replace({
          pathname: "/selesai",
          params: {
            status: data.status,
            mode: data.finish_mode,
            submitted: data.submitted_detected ? "1" : "0",
            finished: data.finished_at,
          },
        });
      } catch (error) {
        if (error instanceof ApiError && error.code === "TERKUNCI") {
          router.replace("/terkunci");
          return;
        }
        if (
          error instanceof ApiError &&
          (error.code === "SESI_KEDALUARSA" || error.code === "SESI_DIPAKAI_PERANGKAT_LAIN")
        ) {
          // The single session-lost handler already cleared the session and set
          // the message; do not overwrite it with a local logout (audit #89).
          router.replace("/login");
          return;
        }
        if (error instanceof ApiError && error.status === 0) {
          if (mode === "MANUAL" && !expiredRef.current) {
            // Close the confirm dialog first: it sits above the toast, so leaving
            // it open made the Selesai button look unresponsive (U13 follow-up).
            setFinishOpen(false);
            toast.show(
              "Tidak bisa menyelesaikan ujian tanpa koneksi. Periksa internet lalu coba lagi.",
              "error",
            );
            return;
          }
          // The server must still record this finish once connectivity returns;
          // otherwise a grace/auto submit could end up as EXPIRED (N6).
          queuePendingFinish(state.sesiId, mode, submittedValue);
          router.replace({
            pathname: "/selesai",
            params: {
              status: submittedValue ? "SELESAI" : "WAKTU_HABIS",
              mode,
              submitted: submittedValue ? "1" : "0",
              offline: "1",
            },
          });
          return;
        }
        // Every specific cause above already returned; whatever reaches here is an
        // unexpected failure, so show the real reason instead of a generic message
        // the student cannot act on (audit #27). Close the dialog so the message is
        // visible and the retry can be pressed.
        setFinishOpen(false);
        toast.show(describeError(error), "error");
      } finally {
        finishingRef.current = false;
        setFinishing(false);
      }
    },
    [token, router, toast, isWindowGuardExempt],
  );

  const startGrace = useCallback((): void => {
    const seconds = useExamStore.getState().graceSubmitSec;
    if (seconds <= 0) {
      void finishExam("AUTO", true);
      return;
    }
    graceOpenRef.current = true;
    graceEndsAtRef.current = Date.now() + seconds * 1000;
    graceStartedAtRef.current = Date.now();
    graceReportedRef.current = false;
    setGraceOpen(true);
    setGraceRemaining(seconds);
  }, [finishExam]);

  const reportGrace = useCallback((): void => {
    if (graceReportedRef.current) {
      return;
    }
    graceReportedRef.current = true;
    const started = graceStartedAtRef.current;
    if (started > 0) {
      enqueueEvent("GRACE_SUBMIT_OFFLINE", {
        duration_sec: Math.max(0, Math.round((Date.now() - started) / 1000)),
        grace_sec: useExamStore.getState().graceSubmitSec,
      });
    }
  }, []);

  const handleTimeUp = useCallback((): void => {
    if (expiredRef.current) {
      return;
    }
    expiredRef.current = true;
    setWarningOpen(false);
    setFinishOpen(false);
    const state = useExamStore.getState();
    if (!onlineRef.current) {
      if (state.submittedDetected || submissionStartedRef.current) {
        startGrace();
      } else {
        setTimeUpOpen(true);
      }
      return;
    }
    void sendHeartbeat().then((data) => {
      if (!data && mountedRef.current) {
        setTimeUpOpen(true);
      }
    });
  }, [sendHeartbeat, startGrace]);

  const markSubmitted = useCallback((): void => {
    if (useExamStore.getState().submittedDetected) {
      return;
    }
    submissionStartedRef.current = true;
    useExamStore.getState().setSubmittedDetected(true);
    setSubmitted(true);
    toast.show(POPUP_COPY.submittedDetected, "success");
    void sendHeartbeat();
  }, [sendHeartbeat, toast]);

  useEffect(() => {
    let screenshotSubscription: { remove: () => void } | null = null;
    // A unique key keeps FLAG_SECURE owned by this screen instance only.
    void ScreenCapture.preventScreenCaptureAsync("ujian-s6").catch(() => undefined);
    try {
      // Android 13 and below only delivers screenshot events with the media
      // permission granted; without it the listener silently never fires.
      // The system dialog briefly backgrounds the app, so flag it as a sanctioned
      // detour: answering it must never cost an EXIT_FORCED strike.
      permissionPromptRef.current = true;
      void ScreenCapture.requestPermissionsAsync()
        .catch(() => undefined)
        .finally(() => {
          permissionPromptRef.current = false;
          if (AppState.currentState === "active") {
            permissionDetourRef.current = false;
            backgroundAtRef.current = null;
          }
        });
      screenshotSubscription = ScreenCapture.addScreenshotListener(() => {
        enqueueEvent("SCREENSHOT_ATTEMPT");
      });
    } catch {
      permissionPromptRef.current = false;
      screenshotSubscription = null;
    }
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(
      () => undefined,
    );
    if (Platform.OS === "android") {
      try {
        NavigationBar.setHidden(true);
      } catch {
        // Navigation bar control is unavailable on this build.
      }
    }
    return () => {
      void ScreenCapture.allowScreenCaptureAsync("ujian-s6").catch(() => undefined);
      screenshotSubscription?.remove();
      void ScreenOrientation.unlockAsync().catch(() => undefined);
      if (Platform.OS === "android") {
        try {
          NavigationBar.setHidden(false);
        } catch {
          // Navigation bar control is unavailable on this build.
        }
      }
    };
  }, []);

  // Asks Android to pin the exam screen again, with a growing cooldown so a
  // declined system confirmation dialog is not re-opened in a tight loop. Audit
  // events are emitted by the polling loop from real pin-state transitions, not
  // from this best-effort call: startLockTask() returns before the student
  // answers the dialog, so its immediate result cannot be trusted.
  const repinKiosk = useCallback((): void => {
    if (Platform.OS !== "android") {
      return;
    }
    const now = Date.now();
    if (now < repinCooldownUntilRef.current) {
      return;
    }
    const attempt = requestKiosk();
    // The system confirmation dialog takes the window focus for a moment; ignore
    // that window change so it is never mistaken for a floating app.
    pinDialogExemptUntilRef.current = now + PIN_DIALOG_EXEMPT_MS;
    if (attempt.result === "NOT_SUPPORTED") {
      // The platform refused the request outright; back off instead of hammering.
      repinCooldownUntilRef.current = now + REPIN_NOT_SUPPORTED_COOLDOWN_MS;
      return;
    }
    // PINNED / ALREADY_PINNED / REQUESTED: the system dialog may still be pending,
    // so the poll loop confirms the real state. A short cooldown keeps the dialog
    // from opening in a tight loop; until a pin is ever observed (student keeps
    // declining) the delay grows so the app does not nag every two seconds.
    repinFailuresRef.current += 1;
    const stillUnconfirmed = !kioskPinObservedRef.current;
    const delay = stillUnconfirmed
      ? Math.min(10_000, REPIN_COOLDOWN_MS * 2 ** Math.max(0, repinFailuresRef.current - 1))
      : REPIN_COOLDOWN_MS;
    repinCooldownUntilRef.current = now + delay;
  }, []);

  // Full exam lockdown: audio silencing, volume-key blocking and Do Not Disturb
  // (only when the student granted that access). Idempotent, best effort, and a
  // no-op without the native module; cleanup restores every layer on unmount
  // (including after a crash-free navigation to the finish screen).
  useEffect(() => {
    startExamLockdown();
    return () => {
      stopExamLockdown();
    };
  }, []);

  // Screen lock (kiosk-lite): ask Android to pin the exam screen, keep native
  // exit detection on, and release the pin when the exam screen goes away.
  useEffect(() => {
    if (Platform.OS !== "android") {
      return;
    }
    setKeepScreenOn(true);
    const attempt = requestKiosk();
    // Ignore the focus change caused by the system pin confirmation dialog.
    pinDialogExemptUntilRef.current = Date.now() + PIN_DIALOG_EXEMPT_MS;
    const pinned = attempt.result === "PINNED" || attempt.result === "ALREADY_PINNED";
    setKioskPinned(pinned);
    kioskPinnedRef.current = pinned;
    if (pinned) {
      // A confirmed pin here is the baseline; an unpin from it must be detected.
      kioskPinObservedRef.current = true;
      enqueueEvent("KIOSK_PINNED", { whitelisted: attempt.whitelisted });
    } else if (attempt.result === "REQUESTED") {
      // The system confirmation dialog is showing. The poll loop reports the pin
      // (and its whitelist state is unknown) once the student confirms it.
    } else if (attempt.result === "NOT_SUPPORTED") {
      enqueueEvent("KIOSK_NOT_SUPPORTED", { whitelisted: attempt.whitelisted });
    }

    const native = getUjiankuCore();
    let leaveSubscription: { remove: () => void } | null = null;
    if (native) {
      try {
        leaveSubscription = native.addListener("onUserLeavesActivity", () => {
          leftActivityRef.current = true;
          enqueueEvent("KIOSK_EXIT_ATTEMPT", { via: "USER_LEAVE" });
        });
      } catch {
        leaveSubscription = null;
      }
    }

    return () => {
      leaveSubscription?.remove();
      setKeepScreenOn(false);
      releaseKiosk();
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    // setBrightnessAsync only changes the window brightness and needs no
    // permission. Requesting WRITE_SETTINGS would push the app to the background
    // and register a false "left the exam" event, so it is deliberately absent.
    Brightness.getBrightnessAsync()
      .then((value) => {
        if (mounted) {
          setBrightness(value);
        }
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
      void Brightness.restoreSystemBrightnessAsync().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    Battery.getBatteryLevelAsync()
      .then((level) => {
        if (mounted && level >= 0) {
          setBattery(Math.round(level * 100));
        }
      })
      .catch(() => undefined);
    const subscription = Battery.addBatteryLevelListener(({ batteryLevel }) => {
      if (!mounted || batteryLevel < 0) {
        return;
      }
      const percent = Math.round(batteryLevel * 100);
      setBattery(percent);
      for (const threshold of [25, 15, 8]) {
        if (percent <= threshold && !batteryWarnedRef.current.has(threshold)) {
          batteryWarnedRef.current.add(threshold);
          toast.show(POPUP_COPY.lowBattery(percent), "error");
        }
      }
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [toast]);

  useEffect(() => {
    if (!sesiId) {
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = (): void => {
      const state = useExamStore.getState();
      const delay = Math.round(
        state.heartbeatSec * 1000 * (1 - HEARTBEAT_JITTER + Math.random() * HEARTBEAT_JITTER * 2),
      );
      timer = setTimeout(() => {
        void sendHeartbeat().then(() => {
          if (!cancelled && mountedRef.current && isActiveStatus(useExamStore.getState().status)) {
            schedule();
          }
        });
      }, delay);
    };
    schedule();
    return () => {
      cancelled = true;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [sesiId, sendHeartbeat]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" || nextState === "inactive") {
        if (backgroundAtRef.current === null) {
          backgroundAtRef.current = Date.now();
        }
        if (permissionPromptRef.current) {
          permissionDetourRef.current = true;
        }
        // Remember whether the screen was pinned, so an unpin performed behind the
        // system UI is still counted after a short absence.
        pinnedAtBackgroundRef.current = kioskPinnedRef.current;
        return;
      }
      if (nextState !== "active") {
        return;
      }
      const backgroundAt = backgroundAtRef.current;
      backgroundAtRef.current = null;
      if (!backgroundAt) {
        return;
      }
      if (permissionDetourRef.current) {
        // The system permission dialog was in front; not a deliberate exit.
        permissionDetourRef.current = false;
        leftActivityRef.current = false;
        pinnedAtBackgroundRef.current = false;
        return;
      }
      const duration = Date.now() - backgroundAt;
      enqueueEvent("RETURN_KE_APLIKASI", { duration_ms: duration });
      // A student who left through the network panel is deliberately in the
      // Settings screen; that detour is audited separately and must not consume
      // an exit-forced strike.
      if (netPanelRef.current) {
        pinnedAtBackgroundRef.current = false;
        leftActivityRef.current = false;
        return;
      }
      if (suppressReturnStrikeRef.current) {
        // The detour budget expired while the student was still away; this return
        // belongs to the sanctioned network flow, so it is not a strike.
        suppressReturnStrikeRef.current = false;
        pinnedAtBackgroundRef.current = false;
        leftActivityRef.current = false;
        return;
      }
      // A phone call is a legitimate interruption (the call UI takes the screen).
      // Returning from it must never consume an exit-forced strike. The native
      // side keeps the timestamp even when JS was paused during the call.
      const lastCallAt = Math.max(
        lastCallAtRef.current,
        getUjiankuCore()?.getLastCallAt() ?? 0,
      );
      if (lastCallAt > 0 && Date.now() - lastCallAt < CALL_EXEMPT_MS) {
        lastCallAtRef.current = lastCallAt;
        pinnedAtBackgroundRef.current = false;
        leftActivityRef.current = false;
        return;
      }
      // An unpin performed while the app was behind the system UI (recents or the
      // unpin confirmation) counts as a kiosk exit even when the student returns
      // in under five seconds. Requiring the native "left activity" signal keeps a
      // passively backgrounded app from being charged on devices that drop the pin.
      const leftActivity = leftActivityRef.current;
      leftActivityRef.current = false;
      const pinnedLost =
        pinnedAtBackgroundRef.current && leftActivity && isKioskActive() === false;
      pinnedAtBackgroundRef.current = false;
      if (duration < 5000 && !pinnedLost) {
        return;
      }
      lastExitChargeAtRef.current = Date.now();
      lastChargeSourceRef.current = "appstate";
      enqueueEvent(
        "EXIT_FORCED",
        pinnedLost
          ? { duration_ms: duration, via: "UNPIN_BACKGROUND" }
          : { duration_ms: duration },
      );
      void sendHeartbeat().then((data) => {
        if (data && mountedRef.current) {
          setForcedCount(data.exit_forced_count);
          setForcedOpen(true);
        }
      });
    });
    return () => subscription.remove();
  }, [sendHeartbeat]);

  // Instant screen-pin monitoring (bug #2). Polling only runs while the exam
  // screen is in front and the session is active; a backgrounded app cannot show
  // the unpin state and the JNI crossing is expensive on old phones.
  useEffect(() => {
    if (Platform.OS !== "android") {
      return;
    }
    const reportUnpin = (): void => {
      const now = Date.now();
      const recentlyCharged = now - lastExitChargeAtRef.current < EXIT_CHARGE_DEDUPE_MS;
      if (recentlyCharged && lastChargeSourceRef.current === "appstate") {
        // The AppState path already charged this same absence; only that case is
        // deduped. A second deliberate unpin inside the window must count too.
        return;
      }
      lastExitChargeAtRef.current = now;
      lastChargeSourceRef.current = "watchdog";
      enqueueEvent("KIOSK_EXIT_ATTEMPT", { via: "UNPIN" });
      // EXIT_FORCED is the only type the server counts as an exit (see
      // applyClientEvents), so an unpin must be reported as one to raise the
      // exit_forced_count and eventually lock the session.
      enqueueEvent("EXIT_FORCED", { duration_ms: 0, via: "UNPIN" });
      void sendHeartbeat().then((data) => {
        if (data && mountedRef.current) {
          setForcedCount(data.exit_forced_count);
          setForcedOpen(true);
        }
      });
    };
    const tick = (): void => {
      if (AppState.currentState !== "active" || netPanelRef.current) {
        return;
      }
      if (!isActiveStatus(useExamStore.getState().status)) {
        return;
      }
      const pinned = isKioskActive();
      if (pinned === null) {
        // Native check failed: keep the last known state instead of charging a
        // false unpin strike.
        return;
      }
      const previous = kioskPinnedRef.current;
      if (pinned !== previous) {
        kioskPinnedRef.current = pinned;
        setKioskPinned(pinned);
      }
      if (pinned) {
        // A confirmed pin resets the backoff so the next unpin reacts instantly.
        repinFailuresRef.current = 0;
        if (!previous) {
          if (kioskPinObservedRef.current) {
            enqueueEvent("KIOSK_PINNED", { via: "REPIN" });
          } else {
            // First confirmation of the system pin dialog (result REQUESTED).
            enqueueEvent("KIOSK_PINNED", { via: "CONFIRM" });
          }
        }
        kioskPinObservedRef.current = true;
        return;
      }
      if (!kioskPinObservedRef.current) {
        // The student never got a pinned screen (e.g. declined the system
        // dialog); that is not an exit, so do not charge an exit-forced strike.
        return;
      }
      // A transition while the exam screen stayed in front is a deliberate unpin,
      // charged immediately (no 5 s tolerance). reportUnpin dedupes against the
      // AppState path when the student actually left the app.
      if (previous) {
        reportUnpin();
        // A fresh unpin deserves an immediate system pin dialog; the cooldown only
        // exists to avoid looping when the student keeps declining it.
        repinCooldownUntilRef.current = 0;
      }
      // Keep trying to restore the pin; repinKiosk applies its own cooldown so
      // the Android confirmation dialog cannot be re-opened in a tight loop.
      repinKiosk();
    };
    // A window/focus change is a good moment to re-check the pin, so the guard
    // callback can request an immediate tick instead of waiting up to 2 s.
    kioskCheckNowRef.current = tick;
    const timer = setInterval(tick, KIOSK_POLL_MS);
    return () => {
      kioskCheckNowRef.current = () => undefined;
      clearInterval(timer);
    };
  }, [repinKiosk, sendHeartbeat]);

  // Coming back to the foreground with the screen no longer pinned re-pins it.
  // Android 10+ blocks background activity starts, so this is a best effort.
  useEffect(() => {
    if (Platform.OS !== "android") {
      return;
    }
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") {
        return;
      }
      // The network-panel flow owns its own re-pin once connectivity returns.
      if (netPanelRef.current) {
        return;
      }
      if (!isActiveStatus(useExamStore.getState().status)) {
        return;
      }
      const pinned = isKioskActive();
      if (pinned === null) {
        return;
      }
      kioskPinnedRef.current = pinned;
      setKioskPinned(pinned);
      if (pinned) {
        kioskPinObservedRef.current = true;
        return;
      }
      // The 5 s AppState rule above owns the punishment for leaving the app; here
      // only the pin is restored. The unpin watchdog dedupes via its timestamp.
      repinKiosk();
    });
    return () => subscription.remove();
  }, [repinKiosk]);

  const clearFloatingTimers = useCallback((): void => {
    if (floatingBlockTimerRef.current) {
      clearTimeout(floatingBlockTimerRef.current);
      floatingBlockTimerRef.current = null;
    }
    if (floatingStrikeTimerRef.current) {
      clearTimeout(floatingStrikeTimerRef.current);
      floatingStrikeTimerRef.current = null;
    }
    if (floatingRetryTimerRef.current) {
      clearTimeout(floatingRetryTimerRef.current);
      floatingRetryTimerRef.current = null;
    }
  }, []);

  /** Keeps the block state and its ref mirror in sync. */
  const updateWindowBlocked = useCallback((value: "SPLIT" | "FLOATING" | null): void => {
    windowBlockedRef.current = value;
    setWindowBlocked(value);
  }, []);

  /**
   * Applies one window-guard snapshot.
   *
   * Owner policy: SPLIT blocks the form and is reported at once (the server locks
   * the session on it). FLOATING blocks the form only after staying on screen for
   * [FLOATING_BLOCK_MS] and is reported once per episode after [FLOATING_STRIKE_MS]
   * (the server counts it as an exit strike). The timers exist because the native
   * guard only emits on change, so a floating window could otherwise stay silent.
   */
  const applyWindowSnapshot = useCallback(
    (snapshot: WindowSnapshot): void => {
      if (snapshot.lastCallAt > lastCallAtRef.current) {
        lastCallAtRef.current = snapshot.lastCallAt;
      }
      const next = classifyWindow(snapshot, {
        appActive: AppState.currentState === "active",
        exempt: isWindowGuardExempt(),
      });
      // A window/focus change can affect the screen pin: re-check it right away.
      kioskCheckNowRef.current();
      const previous = windowStateRef.current;
      windowStateRef.current = next;
      if (next === previous) {
        return;
      }
      if (next === "SAFE") {
        clearFloatingTimers();
        floatingSinceRef.current = null;
        floatingReportedRef.current = false;
        splitReportedRef.current = false;
        updateWindowBlocked(null);
        return;
      }
      // Leaving FLOATING (to SPLIT or SAFE) ends that episode.
      clearFloatingTimers();
      floatingSinceRef.current = null;
      floatingReportedRef.current = false;
      if (next === "SPLIT") {
        // Real split-screen/PiP locks the session at once: cover the form now and
        // let both the event and the next heartbeat carry window_state=SPLIT.
        updateWindowBlocked("SPLIT");
        if (!splitReportedRef.current) {
          splitReportedRef.current = true;
          enqueueEvent("MULTI_WINDOW", { via: "SPLIT", duration_ms: 0 });
          void sendHeartbeat();
        }
        return;
      }
      splitReportedRef.current = false;
      const startedAt = Date.now();
      floatingSinceRef.current = startedAt;
      floatingBlockTimerRef.current = setTimeout(() => {
        floatingBlockTimerRef.current = null;
        if (windowStateRef.current === "FLOATING" && !isWindowGuardExempt()) {
          updateWindowBlocked("FLOATING");
        }
      }, FLOATING_BLOCK_MS);
      floatingStrikeTimerRef.current = setTimeout(() => {
        floatingStrikeTimerRef.current = null;
        const since = floatingSinceRef.current;
        if (
          windowStateRef.current !== "FLOATING" ||
          since === null ||
          floatingReportedRef.current ||
          isWindowGuardExempt()
        ) {
          return;
        }
        floatingReportedRef.current = true;
        enqueueEvent("MULTI_WINDOW", {
          via: "FLOATING",
          duration_ms: Math.max(FLOATING_STRIKE_MS, Date.now() - since),
        });
        // If a heartbeat is already in flight this returns null; retry once so
        // the warning is not delayed until the next scheduled beat (up to ~100 s).
        void sendHeartbeat().then((data) => {
          if (!data) {
            floatingRetryTimerRef.current = setTimeout(() => {
              floatingRetryTimerRef.current = null;
              void sendHeartbeat();
            }, 2000);
          }
        });
      }, FLOATING_STRIKE_MS);
    },
    [clearFloatingTimers, isWindowGuardExempt, sendHeartbeat, updateWindowBlocked],
  );

  // A React Native Modal is a separate window: while a popup is open the activity
  // loses input focus. Mark that as an exemption; the block/strike timers also
  // re-check it, so a popup can never produce a false strike or cover the form.
  const anyPopupOpen =
    warningOpen ||
    finishOpen ||
    hintOpen ||
    forcedOpen ||
    timeUpOpen ||
    graceOpen ||
    refreshOpen;
  useEffect(() => {
    dialogOpenRef.current = anyPopupOpen;
  }, [anyPopupOpen]);


  // Native window guard (split-screen / floating app). The native module is
  // unavailable in Expo Go; then `subscribeWindowGuard` is a no-op and the form
  // simply stays usable instead of crashing.
  useEffect(() => {
    const unsubscribe = subscribeWindowGuard(applyWindowSnapshot);
    return () => {
      unsubscribe();
      clearFloatingTimers();
    };
  }, [applyWindowSnapshot, clearFloatingTimers]);

  useEffect(() => {
    const subscription = NetInfo.addEventListener((state) => {
      const nextOnline = state.isConnected !== false && state.isInternetReachable !== false;
      setNetType(state.type);
      const wasOnline = onlineRef.current;
      onlineRef.current = nextOnline;
      setOnline(nextOnline);
      if (!nextOnline && !offlineStartRef.current) {
        offlineStartRef.current = new Date().toISOString();
        enqueueEvent("OFFLINE_MULAI");
        setOfflineVisible(true);
      } else if (nextOnline && !wasOnline && offlineStartRef.current) {
        const durationSec = Math.max(
          0,
          Math.round((Date.now() - Date.parse(offlineStartRef.current)) / 1000),
        );
        enqueueEvent("OFFLINE_SELESAI", { duration_sec: durationSec });
        offlineStartRef.current = null;
        setOfflineVisible(false);
        void sendHeartbeat();
        if (graceOpenRef.current) {
          reportGrace();
          void finishExam("AUTO", true);
        }
      }
    });
    return () => subscription();
  }, [sendHeartbeat, finishExam, reportGrace]);

  useEffect(() => {
    if (!offlineVisible) {
      return;
    }
    let cancelled = false;
    let delay = 5;
    let seconds = delay;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    setRetrySeconds(seconds);
    const countdown = setInterval(() => {
      seconds = Math.max(0, seconds - 1);
      setRetrySeconds(seconds);
    }, 1000);
    const attempt = async (): Promise<void> => {
      if (cancelled) {
        return;
      }
      await sendHeartbeat();
      if (cancelled || onlineRef.current) {
        return;
      }
      delay = Math.min(60, delay * 2);
      seconds = delay;
      setRetrySeconds(seconds);
      retryTimer = setTimeout(() => void attempt(), delay * 1000);
    };
    retryTimer = setTimeout(() => void attempt(), delay * 1000);
    return () => {
      cancelled = true;
      clearInterval(countdown);
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
    };
  }, [offlineVisible, sendHeartbeat]);

  useEffect(() => {
    const tick = (): void => {
      const state = useExamStore.getState();
      if (!state.endsAt) {
        return;
      }
      const left = Math.max(0, Math.round((Date.parse(state.endsAt) - serverNowMs()) / 1000));
      setRemaining(left);
      if (left > 0 && left <= WARNING_POPUP_SEC && !warningShownRef.current) {
        warningShownRef.current = true;
        setWarningSecondsLeft(WARNING_BUTTON_LOCK_SEC);
        setWarningOpen(true);
      }
      if (left <= 0) {
        handleTimeUp();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [endsAt, handleTimeUp]);

  useEffect(() => {
    if (!warningOpen || warningSecondsLeft <= 0) {
      return;
    }
    const timer = setTimeout(() => setWarningSecondsLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [warningOpen, warningSecondsLeft]);

  useEffect(() => {
    if (!graceOpen) {
      return;
    }
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((graceEndsAtRef.current - Date.now()) / 1000));
      setGraceRemaining(left);
      if (left <= 0) {
        clearInterval(timer);
        setGraceOpen(false);
        graceOpenRef.current = false;
        reportGrace();
        void finishExam("AUTO", true);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [graceOpen, finishExam, reportGrace]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      toast.show(POPUP_COPY.backBlocked, "info");
      return true;
    });
    return () => subscription.remove();
  }, [toast]);

  const allowedHosts = useMemo(() => {
    const hosts = new Set(KNOWN_FORM_HOSTS);
    if (link) {
      const host = hostOf(link);
      if (host) {
        hosts.add(host);
      }
    }
    return Array.from(hosts);
  }, [link]);

  const isAllowedUrl = useCallback(
    (url: string): boolean => {
      if (url.startsWith("about:") || url.startsWith("data:")) {
        return true;
      }
      const host = hostOf(url);
      if (!host) {
        return false;
      }
      return allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
    },
    [allowedHosts],
  );

  const handleNavigation = useCallback(
    (navigation: WebViewNavigation): void => {
      // Only an actual navigation *after* the form's first page finished loading
      // counts as a submission. Google Forms renders its first document on a
      // formResponse URL, so without this guard the exam would look submitted
      // the moment the form opens.
      if (!formLoadedRef.current) {
        return;
      }
      if (navigation.url.includes("formResponse")) {
        submissionStartedRef.current = true;
        markSubmitted();
      }
    },
    [markSubmitted],
  );

  const handleMessage = useCallback(
    (data: string): void => {
      try {
        const payload = JSON.parse(data) as { type?: unknown };
        if (payload.type === "SUBMITTED") {
          submissionStartedRef.current = true;
          markSubmitted();
        }
      } catch {
        // Ignore non-JSON messages from the form.
      }
    },
    [markSubmitted],
  );

  // Ends the deliberate network detour: restores the pin, closes the cover and
  // syncs with the server. Server time and status stay authoritative.
  const closeNetworkPanel = useCallback(
    (connected: boolean): void => {
      if (!netPanelRef.current) {
        return;
      }
      netPanelRef.current = false;
      if (netPanelTimerRef.current) {
        clearTimeout(netPanelTimerRef.current);
        netPanelTimerRef.current = null;
      }
      if (AppState.currentState !== "active") {
        // The detour ended while the student is still in Settings (timeout, or
        // connectivity came back in the background). The AppState watchdog will
        // report the return; it must not be charged as an exit.
        suppressReturnStrikeRef.current = true;
      }
      setNetworkPanelOpen(false);
      // The detour bypasses the normal cooldown: the student is back and the
      // screen must be pinned again right away.
      repinCooldownUntilRef.current = 0;
      repinKiosk();
      void sendHeartbeat();
      if (!connected) {
        toast.show(
          "Jaringan belum tersambung. Waktu ujian tetap berjalan; coba lagi atau panggil pengawas.",
          "error",
        );
      }
    },
    [repinKiosk, sendHeartbeat, toast],
  );

  // Opening the system internet panel requires a temporary unpin: lock task mode
  // blocks every other activity, so pressing the button would otherwise do
  // nothing. The detour is flagged so the unpin is not counted as an exit.
  const openNetworkPanel = useCallback((): void => {
    if (online || netPanelRef.current) {
      return;
    }
    const native = getUjiankuCore();
    if (!native) {
      toast.show(
        "Panel jaringan tidak tersedia di mode pengembangan. Nyalakan Wi-Fi atau data lewat panel notifikasi.",
        "info",
      );
      return;
    }
    // Mark the detour BEFORE releasing the pin and opening another activity, so
    // the AppState detector does not charge this sanctioned absence as an exit.
    netPanelRef.current = true;
    setNetworkPanelOpen(true);
    enqueueEvent("KIOSK_EXIT_ATTEMPT", { via: "NETWORK_PANEL" });
    // The pin must be released first: in lock-task mode Android may silently
    // ignore starting the Settings panel while the task is pinned.
    releaseKiosk();
    kioskPinnedRef.current = false;
    setKioskPinned(false);
    if (netPanelTimerRef.current) {
      clearTimeout(netPanelTimerRef.current);
    }
    netPanelTimerRef.current = setTimeout(() => {
      netPanelTimerRef.current = null;
      closeNetworkPanel(onlineRef.current);
    }, NET_PANEL_TIMEOUT_MS);
    // Android < 10 has no floating internet panel. Opening the full Settings app
    // would background us and register a false exit (audit #79), so we refuse to
    // navigate away and show instructions instead.
    const opened = native.openInternetPanel();
    if (!opened) {
      closeNetworkPanel(onlineRef.current);
      toast.show(
        "HP ini tidak punya panel jaringan cepat. Nyalakan Wi-Fi atau data lewat panel notifikasi, lalu kembali ke aplikasi.",
        "info",
      );
    }
  }, [online, closeNetworkPanel, toast]);

  // Connectivity recovered while the cover is up: resume the exam.
  useEffect(() => {
    if (networkPanelOpen && online) {
      closeNetworkPanel(true);
    }
  }, [networkPanelOpen, online, closeNetworkPanel]);

  // Stop a pending timeout when the screen goes away.
  useEffect(() => {
    return () => {
      if (netPanelTimerRef.current) {
        clearTimeout(netPanelTimerRef.current);
        netPanelTimerRef.current = null;
      }
    };
  }, []);

  const changeBrightness = (value: number): void => {
    setBrightness(value);
    void Brightness.setBrightnessAsync(value).catch(() => undefined);
  };

  const timerColor =
    remaining < 60 ? colors.danger : remaining < 300 ? colors.warning : colors.text;
  const submittedFlag = submitted || submittedDetected;

  if (!link || !ujian || !sesiId) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator color={colors.primary} />
        <AppText variant="small">Menyiapkan ujian...</AppText>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar hidden />
      <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
        <View style={styles.timerWrap}>
          <AppText variant="caption">Sisa waktu</AppText>
          <AppText style={[styles.timer, { color: timerColor }]}>
            {formatRemaining(remaining)}
          </AppText>
          {endsAt ? (
            <AppText variant="caption" style={styles.deadline}>
              Berakhir pukul {formatWibTime(endsAt)}
            </AppText>
          ) : null}
        </View>
        <View style={styles.indicators}>
          <AppText
            variant="caption"
            style={battery !== null && battery <= 15 ? styles.batteryLow : undefined}
          >
            {battery === null ? "Baterai -" : `Baterai ${battery}%`}
          </AppText>
          <View style={styles.networkRow}>
            <View
              style={[
                styles.dot,
                { backgroundColor: online ? colors.success : colors.offline },
              ]}
            />
            <AppText variant="caption">
              {online
                ? netType === "wifi"
                  ? "Wi-Fi"
                  : netType === "cellular"
                    ? "Seluler"
                    : "Online"
                : "Offline"}
            </AppText>
          </View>
          {submittedFlag ? <AppText variant="caption">Terkirim</AppText> : null}
          {Platform.OS === "android" ? (
            <AppText variant="caption">
              {kioskPinned ? "Layar tersemat" : "Layar belum tersemat"}
            </AppText>
          ) : null}
        </View>
      </View>

      {webviewError ? (
        <View style={styles.errorBanner}>
          <AppText variant="caption" style={styles.errorText}>
            {webviewError}
          </AppText>
          <Button
            label="Muat ulang"
            variant="secondary"
            small
            fullWidth={false}
            onPress={() => {
              setWebviewError(null);
              // Same confirmation + 10-second lockout as the bottom panel: a
              // reload can discard answers that were not submitted yet.
              setRefreshOpen(true);
            }}
          />
        </View>
      ) : null}

      <View style={styles.formArea}>
        <WebView
        ref={webviewRef}
        source={{ uri: link }}
        style={styles.webview}
        originWhitelist={["https://*"]}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        allowsLinkPreview={false}
        mixedContentMode="never"
        applicationNameForUserAgent="UjianKu/1.0"
        startInLoadingState
        renderLoading={() => (
          <View style={styles.loadingScreen}>
            <ActivityIndicator color={colors.primary} />
            <AppText variant="small">Memuat form ujian...</AppText>
          </View>
        )}
        onShouldStartLoadWithRequest={(request: { url: string }) => {
          if (isAllowedUrl(request.url)) {
            return true;
          }
          toast.show("Navigasi ke luar form ujian diblokir.", "error");
          return false;
        }}
        onNavigationStateChange={handleNavigation}
        injectedJavaScript={`${HARDEN_JS}\n${DETECT_JS}`}
        injectedJavaScriptForMainFrameOnly
        onLoadEnd={() => {
          // From now on any navigation is a real student action, so a
          // formResponse URL can be trusted as a submission.
          formLoadedRef.current = true;
          webviewRef.current?.injectJavaScript(DETECT_JS);
        }}
        onMessage={(event: { nativeEvent: { data: string } }) =>
          handleMessage(event.nativeEvent.data)
        }
        onError={(event: { nativeEvent: { description: string } }) =>
          setWebviewError(webviewLoadMessage(event.nativeEvent.description))
        }
        onHttpError={(event) =>
          setWebviewError(webviewHttpMessage(event.nativeEvent.statusCode))
        }
        />
        {/*
          Opaque cover over the form only. The WebView stays mounted underneath so
          the student's unsubmitted answers are not lost; the top bar and bottom
          panel stay interactive so Selesai/Petunjuk still work.
        */}
        {windowBlocked ? (
          // `onStartShouldSetResponder` claims every touch so none reaches the
          // WebView below: the form must be completely unusable while covered.
          <View
            style={styles.windowBlockPanel}
            onStartShouldSetResponder={() => true}
            accessibilityViewIsModal
          >
            <View style={styles.overlayCard}>
              <AppText variant="subtitle">{POPUP_COPY.windowGuard.title}</AppText>
              <AppText variant="body" style={styles.overlayBody}>
                {windowBlocked === "SPLIT"
                  ? POPUP_COPY.windowGuard.split
                  : POPUP_COPY.windowGuard.floating}
              </AppText>
              <AppText variant="small" style={styles.overlayBody}>
                {POPUP_COPY.windowGuard.stillRunning}
              </AppText>
            </View>
          </View>
        ) : null}
      </View>

      <View style={[styles.bottomPanel, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <View style={styles.brightnessRow}>
          <AppText variant="caption">Kecerahan</AppText>
          <View style={styles.brightnessSlider}>
            <BrightnessSlider value={brightness} onChange={changeBrightness} />
          </View>
        </View>
        <View style={styles.actionsRow}>
          <PanelAction
            label="Muat ulang"
            hint={refreshCooldown > 0 ? `Tunggu ${refreshCooldown} dtk` : undefined}
            disabled={refreshCooldown > 0 || finishing}
            onPress={() => setRefreshOpen(true)}
          />
          <PanelAction label="Petunjuk" onPress={() => setHintOpen(true)} />
          <Pressable
            style={({ pressed }) => [styles.finishButton, pressed && styles.pressed]}
            onPress={() => setFinishOpen(true)}
            disabled={finishing}
            accessibilityRole="button"
            accessibilityState={{ disabled: finishing }}
          >
            <AppText variant="button" style={{ color: colors.onPrimary }}>
              {finishing ? "Menyelesaikan…" : "Selesai"}
            </AppText>
          </Pressable>
        </View>
      </View>

      {networkPanelOpen ? (
        <View style={[styles.offlineOverlay, styles.networkOverlay]}>
          <View style={styles.overlayCard}>
            <AppText variant="subtitle">Mengatur jaringan</AppText>
            <AppText variant="body" style={styles.overlayBody}>
              Ikuti pengaturan Wi-Fi atau data seluler di layar HP, lalu kembali ke aplikasi ini.
              Layar ujian akan terbuka otomatis setelah internet tersambung, dan aplikasi akan
              menyematkan layar lagi secara otomatis.
            </AppText>
            <AppText variant="small" style={styles.overlayBody}>
              Waktu ujian tetap berjalan selama kamu mengatur jaringan.
            </AppText>
            <ActivityIndicator color={colors.primary} />
            <Button
              label="Kembali ke ujian"
              variant="secondary"
              onPress={() => closeNetworkPanel(onlineRef.current)}
            />
          </View>
        </View>
      ) : null}

      {offlineVisible ? (
        <View
          style={styles.offlineOverlay}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          accessibilityViewIsModal
        >
          <View style={styles.overlayCard}>
            <AppText variant="subtitle">{POPUP_COPY.offline.title}</AppText>
            <AppText variant="body" style={styles.overlayBody}>
              {POPUP_COPY.offline.body(
                retrySeconds,
                Math.max(1, Math.round(offlineToleranceSec / 60)),
              )}
            </AppText>
            <Button
              label="Periksa koneksi"
              variant="secondary"
              loading={checkingConnection}
              onPress={() => void checkConnection()}
            />
            {/*
              Network is the second step of the offline recovery flow, so the
              button sits directly under "Periksa koneksi" instead of the bottom
              panel (that slot now holds "Muat ulang").
            */}
            <Button label="Jaringan" variant="secondary" onPress={openNetworkPanel} />
          </View>
        </View>
      ) : null}

      {graceOpen ? (
        <View
          style={[styles.offlineOverlay, styles.graceOverlay]}
          accessibilityRole="alert"
          accessibilityViewIsModal
        >
          <View style={styles.overlayCard}>
            <AppText variant="subtitle">{POPUP_COPY.graceSubmit.title}</AppText>
            <AppText variant="body" style={styles.overlayBody}>
              {POPUP_COPY.graceSubmit.body(graceSubmitSec)}
            </AppText>
            <AppText variant="monoLarge" style={styles.graceCountdown}>
              {formatRemaining(graceRemaining)}
            </AppText>
            <ActivityIndicator color={colors.primary} />
          </View>
        </View>
      ) : null}

      <Popup
        visible={warningOpen}
        title={POPUP_COPY.timeWarning.title}
        body={POPUP_COPY.timeWarning.body}
        buttons={[
          {
            label: POPUP_COPY.timeWarning.button,
            onPress: () => setWarningOpen(false),
            disabled: warningSecondsLeft > 0,
          },
        ]}
      />

      <Popup
        visible={finishOpen}
        title={POPUP_COPY.finishConfirm.title}
        body={POPUP_COPY.finishConfirm.body}
        buttons={[
          {
            label: POPUP_COPY.finishConfirm.cancel,
            onPress: () => setFinishOpen(false),
            variant: "secondary",
            disabled: finishing,
          },
          {
            label: POPUP_COPY.finishConfirm.confirm,
            // Keep the dialog open while the request runs; closing it immediately
            // made the button look unresponsive on a slow connection.
            onPress: () => void finishExam("MANUAL", submittedFlag),
            variant: "primary",
            disabled: finishing,
            loading: finishing,
          },
        ]}
      />

      <Popup
        visible={hintOpen}
        title="Petunjuk Ujian"
        body={`${ujian.judul}\n${ujian.mapel}\n\n1. ${POPUP_COPY.keepInside(maxExitForced)}.\n2. Waktu mengikuti server dan berjalan sampai jadwal tutup${endsAt ? ` pukul ${formatWibTime(endsAt)}` : ""}.\n3. Kerjakan semua soal di form, lalu kirim jawaban di form.\n4. Tekan tombol Selesai setelah jawaban terkirim.\n5. Jika koneksi terputus, jangan tutup aplikasi; jawaban akan disinkronkan saat koneksi kembali.`}
        buttons={[{ label: "Mengerti", onPress: () => setHintOpen(false) }]}
      />

      <Popup
        visible={refreshOpen}
        title={POPUP_COPY.refreshForm.title}
        body={POPUP_COPY.refreshForm.body}
        buttons={[
          {
            label: POPUP_COPY.refreshForm.cancel,
            onPress: () => setRefreshOpen(false),
            variant: "secondary",
          },
          {
            label: POPUP_COPY.refreshForm.confirm,
            onPress: reloadForm,
            variant: "primary",
          },
        ]}
      />

      <Popup
        visible={forcedOpen}
        title={forcedLocked ? POPUP_COPY.locked.title : POPUP_COPY.forcedExit.title}
        body={
          forcedLocked
            ? POPUP_COPY.locked.body(maxExitForced)
            : POPUP_COPY.forcedExit.body(forcedCount, maxExitForced)
        }
        buttons={[
          {
            label: forcedLocked ? POPUP_COPY.locked.button : POPUP_COPY.forcedExit.button,
            onPress: () => {
              setForcedOpen(false);
              if (lockedAfterWarningRef.current) {
                lockedAfterWarningRef.current = false;
                router.replace("/terkunci");
              }
            },
          },
        ]}
      />

      <Popup
        visible={timeUpOpen}
        title={POPUP_COPY.timeUp.title}
        body={POPUP_COPY.timeUp.body}
        buttons={[
          {
            label: "Lihat ringkasan",
            onPress: () =>
              router.replace({
                pathname: "/selesai",
                params: {
                  status: "WAKTU_HABIS",
                  mode: "EXPIRED",
                  submitted: submittedFlag ? "1" : "0",
                  offline: "1",
                },
              }),
          },
        ]}
      />
    </View>
  );
}

function PanelAction({
  label,
  hint,
  disabled = false,
  onPress,
}: {
  label: string;
  hint?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.panelAction,
        disabled && styles.panelActionDisabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <AppText variant="caption" style={styles.panelActionText}>
        {label}
      </AppText>
      {hint ? (
        <AppText variant="caption" style={styles.panelActionHint}>
          {hint}
        </AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  loadingScreen: {
    flex: 1,
    minHeight: 240,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.bg,
  },
  topBar: {
    zIndex: 41,
    position: "relative",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    backgroundColor: colors.bg,
  },
  batteryLow: { color: colors.dangerText },
  timerWrap: { flexShrink: 0, gap: 0 },
  timer: { fontFamily: fonts.mono, fontSize: 24, lineHeight: 30, fontVariant: ["tabular-nums"] },
  deadline: { color: colors.text2 },
  indicators: { flexShrink: 1, alignItems: "flex-end", gap: spacing.xxs },
  networkRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  formArea: { flex: 1 },
  webview: { flex: 1, backgroundColor: colors.bg },
  // Fully opaque: the exam form must not be visible/usable while the screen is
  // split or a floating app is on top of the exam.
  windowBlockPanel: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
    zIndex: 20,
  },
  errorBanner: {
    backgroundColor: colors.dangerBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.dangerBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  errorText: { flex: 1, flexShrink: 1, color: colors.dangerText },
  bottomPanel: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    backgroundColor: colors.bg,
    gap: spacing.xxs,
    // Sits above the offline overlay (zIndex 40) so Selesai/Petunjuk and the
    // reload button stay reachable while the exam is offline.
    zIndex: 41,
  },
  brightnessRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  brightnessSlider: { flex: 1 },
  actionsRow: { flexDirection: "row", gap: spacing.xs },
  panelAction: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg,
  },
  panelActionText: { color: colors.text2, fontFamily: fonts.medium, textAlign: "center" },
  panelActionHint: { color: colors.text2, textAlign: "center" },
  panelActionDisabled: { backgroundColor: colors.surface, opacity: 0.6 },
  finishButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.8 },
  offlineOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.scrim,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
    zIndex: 40,
  },
  graceOverlay: { zIndex: 50, backgroundColor: colors.scrimStrong },
  // Fully opaque: the exam form must not be visible while the network is fixed.
  networkOverlay: { zIndex: 45, backgroundColor: colors.bg },
  overlayCard: {
    width: "100%",
    maxWidth: 380,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    backgroundColor: colors.bg,
    gap: spacing.sm,
  },
  overlayBody: { color: colors.text2 },
  graceCountdown: { textAlign: "center", color: colors.primary },
});
