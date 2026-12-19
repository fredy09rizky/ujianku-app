import { ApiError } from "@ujianku/shared";
import type { AccelStats, DeviceSignals } from "@ujianku/shared";
import { bytesToHex } from "@noble/hashes/utils";
import { sha256 } from "@noble/hashes/sha256";
import * as Device from "expo-device";
import * as SecureStore from "expo-secure-store";
import { getUjiankuCore } from "./native";

const INSTALL_KEY = "ujianku.device.install";

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return bytesToHex(buffer);
}

async function getInstallId(): Promise<string> {
  try {
    const stored = await SecureStore.getItemAsync(INSTALL_KEY);
    if (stored && stored.length >= 16) {
      return stored;
    }
    const created = randomHex(16);
    await SecureStore.setItemAsync(INSTALL_KEY, created);
    return created;
  } catch {
    // Fail closed: a fresh hardware-only hash would silently become a different
    // device identity and break session/attestation binding.
    throw new ApiError(
      "INTERNAL",
      "Penyimpanan aman perangkat tidak tersedia. Tidak bisa memverifikasi perangkat; coba lagi atau hubungi pengawas.",
      0,
    );
  }
}

/**
 * Stable per-(device, install) fingerprint.
 *
 * The hardware part alone is not stable: Android changes ANDROID_ID on factory
 * reset and the build fingerprint after an OTA update. Because the server
 * stores this value to match a running exam session (PLAN 8.1 "HP menyala,
 * login lagi"), an unstable value would strand a student who simply rebooted.
 *
 * The install id is generated once and kept in SecureStore, so the fingerprint
 * survives restarts and OS updates on the same installation. It changes only on
 * factory reset or app reinstall, which also loses the session anyway.
 */
export async function getDeviceFingerprint(): Promise<string> {
  const native = getUjiankuCore();
  if (native) {
    const hardware = native.getDeviceFingerprint();
    if (hardware.length < 16) {
      throw new ApiError("INTERNAL", "Fingerprint perangkat tidak valid.", 0);
    }
    const installId = await getInstallId();
    return bytesToHex(sha256(new TextEncoder().encode(`v2:${hardware.trim()}:${installId}`)));
  }
  if (__DEV__) {
    let installId = await SecureStore.getItemAsync(INSTALL_KEY);
    if (!installId) {
      installId = randomHex(16);
      await SecureStore.setItemAsync(INSTALL_KEY, installId);
    }
    const material = `dev:${Device.modelName ?? "unknown"}:${Device.osVersion ?? "unknown"}:${installId}`;
    return bytesToHex(sha256(new TextEncoder().encode(material)));
  }
  throw new ApiError(
    "INTERNAL",
    "Pemeriksaan perangkat memerlukan APK resmi UjianKu yang dibagikan pengawas.",
    0,
  );
}

export interface NativePreflightResult {
  available: boolean;
  emulator: boolean;
  rooted: boolean;
  userCa: boolean;
  /**
   * True when the CA check itself failed. Kept separate from `userCa` so a broken
   * keystore lookup is never mistaken for "no certificate installed" (#76).
   */
  userCaCheckFailed: boolean;
  multiWindow: boolean;
  /** True when the exam activity itself is in picture-in-picture. */
  pip: boolean;
  /** True when the exam activity's window currently has input focus. */
  windowFocused: boolean;
  signatureValid: boolean;
}

/**
 * Raw device signals for the server-side risk score (APK v11+).
 *
 * `null` means the native module (or the collector) is unavailable, e.g. Expo Go.
 * The preflight screen then sends no `signals`, and the server refuses the check
 * with `PEMERIKSAAN_PERANGKAT_DIPERLUKAN` instead of trusting weaker evidence.
 */
export interface IntegrityProbe {
  signals: DeviceSignals;
  accel: AccelStats | null;
}

/** Collects the raw device signals; call once per preflight (≈4 detik). */
export async function runIntegrityProbe(): Promise<IntegrityProbe | null> {
  const native = getUjiankuCore();
  if (!native || typeof native.collectSignals !== "function") {
    return null;
  }
  try {
    const signals = await native.collectSignals();
    // The accelerometer probe is the slow part (≈4 s); a failure is not fatal,
    // the server just scores the remaining signals.
    const accel =
      typeof native.probeAccelerometer === "function"
        ? await native.probeAccelerometer(200, 6000).catch(() => null)
        : null;
    return { signals: signals as DeviceSignals, accel };
  } catch {
    return null;
  }
}

export function runNativePreflight(): NativePreflightResult {
  const native = getUjiankuCore();
  if (!native) {
    return {
      available: false,
      emulator: false,
      rooted: false,
      userCa: false,
      userCaCheckFailed: false,
      multiWindow: false,
      pip: false,
      windowFocused: false,
      signatureValid: false,
    };
  }
  // hasUserCa rejects when the store cannot be read; that is a distinct outcome.
  let userCa = false;
  let userCaCheckFailed = false;
  try {
    userCa = native.hasUserCa();
  } catch {
    userCaCheckFailed = true;
  }
  return {
    available: true,
    emulator: native.isEmulator(),
    rooted: native.isRooted(),
    userCa,
    userCaCheckFailed,
    multiWindow: native.isInMultiWindowMode(),
    pip: native.isInPictureInPictureMode(),
    windowFocused: native.isWindowFocused(),
    // No hash argument: the expected fingerprint lives in native resources so a
    // patched JS bundle cannot make this check pass (audit #73).
    signatureValid: native.apkSignatureValid(),
  };
}
