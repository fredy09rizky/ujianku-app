import { requireNativeModule } from "expo-modules-core";
import type { EventSubscription } from "expo-modules-core";

export type KioskStartResult =
  | "PINNED"
  | "ALREADY_PINNED"
  /** Pin request issued; the student still has to confirm the system dialog. */
  | "REQUESTED"
  | "NOT_SUPPORTED"
  | "NO_ACTIVITY";

/** Snapshot pushed by the native window guard; all fields are raw OS facts. */
export interface WindowStatePayload {
  multi_window: boolean;
  pip: boolean;
  focused: boolean;
  resumed: boolean;
  /** A phone call is ringing/active; the app must not punish that interruption. */
  in_call: boolean;
  /** Epoch millis of the last observed call (0 when none was observed). */
  last_call_at: number;
}

export interface UjiankuCoreNative {
  isEmulator(): boolean;
  isRooted(): boolean;
  /**
   * True when a user-installed CA certificate is present. Rejects when the
   * keystore cannot be read, which is not the same as "no certificate" (#76).
   */
  hasUserCa(): boolean;
  isInMultiWindowMode(): boolean;
  isInPictureInPictureMode(): boolean;
  isWindowFocused(): boolean;
  /** Starts the ~750 ms window-state sampler and the `onWindowState` events. */
  startWindowGuard(): void;
  stopWindowGuard(): void;
  /**
   * Lowers media/notification/ring volume for the exam and saves the old values.
   * Best effort: silent ringer mode may be refused by the OS without Do Not
   * Disturb access, but media/notification volume still drops.
   */
  startExamAudio(): void;
  /** Restores the volume values saved by [startExamAudio]. */
  stopExamAudio(): void;
  /**
   * Swallows the physical volume keys while enabled, so the system volume panel
   * cannot take focus and be mistaken for a floating app (APK v9, U18).
   */
  setVolumeKeysBlocked(enabled: boolean): void;
  isVolumeKeysBlocked(): boolean;
  /** True when the user granted Android's "Jangan Ganggu" special access. */
  hasDndAccess(): boolean;
  /** Opens the system screen that grants Do Not Disturb access. */
  openDndAccessSettings(): void;
  /**
   * Sets the interruption filter to NONE and remembers the previous one.
   * Returns false when the access was not granted.
   */
  startDndSilence(): boolean;
  /** Restores the interruption filter saved by [startDndSilence]. */
  stopDndSilence(): void;
  isDndSilenceActive(): boolean;
  /** Epoch millis of the last observed phone call (0 when none). */
  getLastCallAt(): number;
  /**
   * Verifies the APK signing certificate against the hash compiled into native
   * resources. Intentionally takes no argument (audit #73).
   */
  apkSignatureValid(): boolean;
  getDeviceFingerprint(): string;
  /**
   * Opens the floating internet panel. Returns false on Android < 10, where the
   * only option would be the full Settings app (audit #79).
   */
  openInternetPanel(): boolean;
  /** Requests Android screen pinning (lock task mode) for the exam screen. */
  startExamKiosk(): KioskStartResult;
  /** Releases lock task mode. Safe to call when not pinned. */
  stopExamKiosk(): void;
  isKioskActive(): boolean;
  isKioskWhitelisted(): boolean;
  keepScreenOn(enabled: boolean): void;
  addListener(
    eventName: "onUserLeavesActivity" | "onActivityEntersBackground",
    listener: () => void,
  ): EventSubscription;
  addListener(
    eventName: "onWindowState",
    listener: (payload: WindowStatePayload) => void,
  ): EventSubscription;
}

let nativeModule: UjiankuCoreNative | null = null;
try {
  nativeModule = requireNativeModule<UjiankuCoreNative>("UjiankuCore");
} catch {
  nativeModule = null;
}

export function getUjiankuCore(): UjiankuCoreNative | null {
  return nativeModule;
}
