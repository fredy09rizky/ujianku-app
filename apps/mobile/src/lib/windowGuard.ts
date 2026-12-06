import type {
  UjiankuCoreNative,
  WindowStatePayload,
} from "../../modules/ujianku-core";

/**
 * Client-side window guard for the exam screen.
 *
 * Detects the two ways a student can take the exam out of "one full screen":
 * - SPLIT: the UjianKu activity itself is split-screen/freeform (or in PiP).
 * - FLOATING: another app/PiP window takes the screen focus while our activity
 *   is still resumed.
 *
 * The classifier is pure and this module intentionally has no React Native
 * runtime imports, so it can be unit tested with the Node logic checks. The
 * native module is injected by `native.ts`.
 */

export type WindowClassification = "SAFE" | "SPLIT" | "FLOATING";

export interface WindowSnapshot {
  multiWindow: boolean;
  pip: boolean;
  focused: boolean;
  resumed: boolean;
  /** A phone call is ringing/active; a call is not cheating. */
  inCall: boolean;
  /** Epoch millis of the last observed call (0 when none was observed). */
  lastCallAt: number;
}

/** A floating window must stay on screen this long before the form is blocked. */
export const FLOATING_BLOCK_MS = 1200;
/** A floating window that survives this long is reported to the server (strike). */
export const FLOATING_STRIKE_MS = 10000;

/**
 * Owner policy: real split-screen/PiP is not a strike, it blocks the form
 * immediately (the server locks the session from the SPLIT report). A floating
 * app only blocks after [FLOATING_BLOCK_MS] and is reported once per episode
 * after [FLOATING_STRIKE_MS]. Everything else — including the sanctioned
 * prompts/detours listed in `exempt` — stays SAFE so no false strike is charged.
 */
export function classifyWindow(
  snapshot: WindowSnapshot,
  context: { appActive: boolean; exempt: boolean },
): WindowClassification {
  // An incoming phone call is not an attempt to cheat. The call UI takes the
  // focus (and may even put us in the background), so never block or punish it.
  if (snapshot.inCall) {
    return "SAFE";
  }
  if (snapshot.multiWindow || snapshot.pip) {
    return "SPLIT";
  }
  if (!snapshot.focused && snapshot.resumed && context.appActive && !context.exempt) {
    return "FLOATING";
  }
  return "SAFE";
}

let nativeModule: UjiankuCoreNative | null = null;

/**
 * Injects the native bridge used by [subscribeWindowGuard]. Called once by
 * `native.ts`; passing null (Expo Go / missing module) makes the guard a no-op.
 */
export function registerWindowGuardNative(module: UjiankuCoreNative | null): void {
  nativeModule = module;
}

function toSnapshot(payload: WindowStatePayload): WindowSnapshot {
  return {
    multiWindow: payload.multi_window,
    pip: payload.pip,
    focused: payload.focused,
    resumed: payload.resumed,
    inCall: payload.in_call === true,
    lastCallAt: Number.isFinite(payload.last_call_at) ? payload.last_call_at : 0,
  };
}

/**
 * Starts the native window guard and forwards every state change. Returns a
 * cleanup function that stops the sampler and removes the listener. Safe when
 * the native module is unavailable or misbehaves.
 */
export function subscribeWindowGuard(onChange: (snapshot: WindowSnapshot) => void): () => void {
  const native = nativeModule;
  if (!native) {
    return () => undefined;
  }
  let subscription: { remove: () => void } | null = null;
  try {
    subscription = native.addListener("onWindowState", (payload) => {
      onChange(toSnapshot(payload));
    });
    native.startWindowGuard();
  } catch {
    try {
      subscription?.remove();
    } catch {
      // Nothing to release.
    }
    return () => undefined;
  }
  let active = true;
  return () => {
    if (!active) {
      return;
    }
    active = false;
    try {
      native.stopWindowGuard();
    } catch {
      // The module may already be gone; nothing else to do.
    }
    try {
      subscription?.remove();
    } catch {
      // Same here.
    }
  };
}
