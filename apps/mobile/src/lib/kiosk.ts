import type { KioskStartResult } from "./native";
import { getUjiankuCore } from "./native";

/**
 * Screen-lock (kiosk) helper for the exam screen.
 *
 * Honest limitations (see README §6 and AGENTS §3):
 * - Without Device Owner / MDM, Android only offers *screen pinning*: the student
 *   sees a system confirmation dialog and can always unpin with back + recents.
 * - Even when pinned, the student can leave via the unpin gesture, so we still
 *   detect the exit (AppState + onUserLeavesActivity) and report it to the server.
 * - We never try to block the home button; that is not possible for a normal app.
 */

export interface KioskAttempt {
  result: KioskStartResult | "MODULE_UNAVAILABLE";
  whitelisted: boolean;
}

/** Asks Android to pin the exam screen. Safe to call repeatedly. */
export function requestKiosk(): KioskAttempt {
  const native = getUjiankuCore();
  if (!native) {
    return { result: "MODULE_UNAVAILABLE", whitelisted: false };
  }
  try {
    const whitelisted = native.isKioskWhitelisted();
    const result = native.startExamKiosk();
    return { result, whitelisted };
  } catch {
    return { result: "NOT_SUPPORTED", whitelisted: false };
  }
}

/** Releases lock task mode when leaving the exam screen. */
export function releaseKiosk(): void {
  const native = getUjiankuCore();
  if (!native) {
    return;
  }
  try {
    native.stopExamKiosk();
  } catch {
    // Already released or the platform refused; nothing else to do.
  }
}

/**
 * Current screen-pin state. `null` means the native call failed (transient JNI
 * error); that must NOT be read as "unpinned", otherwise one failed call would
 * charge an honest student with a forced exit (three of those lock the exam).
 * Callers skip their decision when this returns `null`.
 */
export function isKioskActive(): boolean | null {
  const native = getUjiankuCore();
  if (!native) {
    // No native module (Expo Go / debug): there is no pin to monitor.
    return false;
  }
  try {
    return native.isKioskActive();
  } catch {
    return null;
  }
}

export function setKeepScreenOn(enabled: boolean): void {
  const native = getUjiankuCore();
  if (!native) {
    return;
  }
  try {
    native.keepScreenOn(enabled);
  } catch {
    // Non-fatal: expo-keep-awake is the primary mechanism.
  }
}
