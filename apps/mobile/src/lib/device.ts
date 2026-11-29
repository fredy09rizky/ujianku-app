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

export async function getDeviceFingerprint(): Promise<string> {
  const native = getUjiankuCore();
  if (native) {
    const fingerprint = native.getDeviceFingerprint();
    if (fingerprint.length >= 16) {
      return fingerprint;
    }
    throw new ApiError("INTERNAL", "Fingerprint perangkat tidak valid.", 0);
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
