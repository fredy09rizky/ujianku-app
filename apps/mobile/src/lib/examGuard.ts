import { getUjiankuCore } from "./native";

/**
 * Snapshot of the Android Do Not Disturb (Jangan Ganggu) state used by the
 * device-check screen. `supported` is false on Expo Go or when the native
 * module is missing, so the UI can say "tidak tersedia" instead of pretending.
 */
export interface DndState {
  supported: boolean;
  granted: boolean;
  silenced: boolean;
}

const EMPTY: DndState = { supported: false, granted: false, silenced: false };

export function getDndState(): DndState {
  const native = getUjiankuCore();
  if (!native || typeof native.hasDndAccess !== "function") {
    return EMPTY;
  }
  try {
    return {
      supported: true,
      granted: native.hasDndAccess(),
      silenced: native.isDndSilenceActive(),
    };
  } catch {
    return EMPTY;
  }
}

/** Opens the system screen where the student grants Do Not Disturb access. */
export function openDndAccessSettings(): void {
  const native = getUjiankuCore();
  try {
    native?.openDndAccessSettings();
  } catch {
    // The settings screen is optional; the exam must still be usable.
  }
}

let lockdownActive = false;

/**
 * Starts every exam-only silencing layer at once:
 * - media/notification/ring volume lowered (best effort, APK v8),
 * - physical volume keys swallowed so the system panel cannot appear (v9),
 * - Do Not Disturb enabled when the student granted that access (v9).
 *
 * Every layer is independent and best effort: a vendor ROM refusing one must
 * never crash the exam screen. Safe to call twice.
 */
export function startExamLockdown(): void {
  const native = getUjiankuCore();
  if (!native) {
    return;
  }
  if (lockdownActive) {
    return;
  }
  lockdownActive = true;
  try {
    native.startExamAudio();
  } catch {
    // Best effort; the volume-key block still runs.
  }
  try {
    native.setVolumeKeysBlocked(true);
  } catch {
    // Best effort.
  }
  try {
    if (native.hasDndAccess()) {
      native.startDndSilence();
    }
  } catch {
    // Best effort: calls still ring when the student declined the access.
  }
}

/** Restores every layer changed by [startExamLockdown]. Safe to call twice. */
export function stopExamLockdown(): void {
  const native = getUjiankuCore();
  if (!native) {
    return;
  }
  if (!lockdownActive) {
    return;
  }
  lockdownActive = false;
  try {
    native.stopDndSilence();
  } catch {
    // Best effort.
  }
  try {
    native.setVolumeKeysBlocked(false);
  } catch {
    // Best effort.
  }
  try {
    native.stopExamAudio();
  } catch {
    // Best effort.
  }
}

export function isExamLockdownActive(): boolean {
  return lockdownActive;
}
