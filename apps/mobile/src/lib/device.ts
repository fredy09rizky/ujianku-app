import { ApiError } from "@ujianku/shared";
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
    // SecureStore unavailable: fall back to the hardware-only fingerprint.
    return "";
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
    if (!installId) {
      return hardware;
    }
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
  multiWindow: boolean;
  signatureValid: boolean;
}

export function runNativePreflight(expectedSignature: string): NativePreflightResult {
  const native = getUjiankuCore();
  if (!native) {
    return {
      available: false,
      emulator: false,
      rooted: false,
      userCa: false,
      multiWindow: false,
      signatureValid: false,
    };
  }
  return {
    available: true,
    emulator: native.isEmulator(),
    rooted: native.isRooted(),
    userCa: native.hasUserCa(),
    multiWindow: native.isInMultiWindowMode(),
    signatureValid: native.apkSignatureValid(expectedSignature),
  };
}
