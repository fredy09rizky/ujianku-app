import { requireNativeModule } from "expo-modules-core";

export interface UjiankuCoreNative {
  isEmulator(): boolean;
  isRooted(): boolean;
  hasUserCa(): boolean;
  isInMultiWindowMode(): boolean;
  apkSignatureValid(expectedSha256: string): boolean;
  getDeviceFingerprint(): string;
  openInternetPanel(): void;
  requestScreenPinning(): void;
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
