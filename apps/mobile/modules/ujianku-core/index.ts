import { requireNativeModule } from "expo-modules-core";
import type { EventSubscription } from "expo-modules-core";

export type KioskStartResult =
  | "PINNED"
  | "ALREADY_PINNED"
  | "NOT_SUPPORTED"
  | "NO_ACTIVITY";

export interface UjiankuCoreNative {
  isEmulator(): boolean;
  isRooted(): boolean;
  hasUserCa(): boolean;
  isInMultiWindowMode(): boolean;
  apkSignatureValid(expectedSha256: string): boolean;
  getDeviceFingerprint(): string;
  openInternetPanel(): void;
  /** Requests Android screen pinning (lock task mode) for the exam screen. */
  startExamKiosk(): KioskStartResult;
  /** Releases lock task mode. Safe to call when not pinned. */
  stopExamKiosk(): void;
  isKioskActive(): boolean;
  isKioskWhitelisted(): boolean;
  bringAppToFront(): boolean;
  keepScreenOn(enabled: boolean): void;
  addListener(
    eventName: "onUserLeavesActivity" | "onActivityEntersBackground",
    listener: () => void,
  ): EventSubscription;
}

let nativeModule: UjiankuCoreNative | null = null;
try {
  nativeModule = requireNativeModule<UjiankuCoreNative>("UjiankuCore");
} catch {
  nativeModule = null;
}

export const isUjiankuCoreAvailable: boolean = nativeModule !== null;

export function getUjiankuCore(): UjiankuCoreNative | null {
  return nativeModule;
}
