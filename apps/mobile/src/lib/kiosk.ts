import type { KioskStartResult } from "./native";
import { getUjiankuCore } from "./native";

/**
 * Screen-lock (kiosk) helper for the exam screen.
 *
 * Honest limitations (see PLAN 9.6 and DECISIONS.md):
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

export function isKioskActive(): boolean {
  const native = getUjiankuCore();
  if (!native) {
    return false;
  }
  try {
    return native.isKioskActive();
  } catch {
    return false;
  }
}

/**
 * Tries to pull our activity back to the foreground after the student left.
 * Android 10+ blocks background activity starts, so this returns false often;
 * the caller must then show the "return to the app" overlay instead.
 */
export function tryReturnToApp(): boolean {
  const native = getUjiankuCore();
  if (!native) {
    return false;
  }
  try {
    return native.bringAppToFront();
  } catch {
    return false;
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
