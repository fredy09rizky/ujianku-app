import type { AccelStats } from "@ujianku/shared";
import { requireNativeModule } from "expo-modules-core";
import type { EventSubscription } from "expo-modules-core";

// The accelerometer result type comes straight from the shared contract, so the
// native wrapper can never drift from what the server validates.
export type { AccelStats };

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

/** Raw `Build.*` fields plus the Android release the APK is running on. */
export interface UjiankuBuildInfo {
  fingerprint?: string;
  model?: string;
  manufacturer?: string;
  brand?: string;
  device?: string;
  product?: string;
  hardware?: string;
  board?: string;
  host?: string;
  tags?: string;
  type?: string;
  id?: string;
  android_release?: string;
  sdk_int?: number;
}

/** Properties describing an x86-native-bridge (houdini/ndk_translation) setup. */
export interface UjiankuNativeBridge {
  isa_arm?: string | null;
  isa_arm64?: string | null;
  bridge?: string | null;
  enabled?: boolean | null;
}

/** GPU strings obtained from a hidden 1x1 EGL pbuffer. */
export interface UjiankuGlInfo {
  vendor?: string | null;
  renderer?: string | null;
  version?: string | null;
}

export interface UjiankuBatteryInfo {
  level: number;
  status: number;
  charging: boolean;
}

/** Fresh hardware-attestation proof: DER certificate chain + ECDSA signature. */
export interface KeyAttestationProof {
  /** Base64url (unpadded) DER certificates, leaf first. */
  chain: string[];
  /** Base64url (unpadded) DER ECDSA signature over the canonical message. */
  signature: string;
}

/**
 * Raw device-integrity snapshot collected by the native module for APK v11.
 *
 * Mirrors `DeviceSignals` in `@ujianku/shared`; field names are snake_case to
 * match the server schema exactly. `null` means the OS refused the check (never
 * "clean"); an absent key means the client did not collect that signal.
 */
export interface UjiankuDeviceSignals {
  v: 1;
  /** Epoch millis when the snapshot was taken. */
  collected_at?: number;
  build?: UjiankuBuildInfo;
  fingerprint_coherent?: boolean | null;
  first_api_level?: number | null;
  first_api_level_anomaly?: boolean | null;
  abis?: string[];
  x86_abi?: boolean | null;
  mixed_abi?: boolean | null;
  native_bridge?: UjiankuNativeBridge;
  build_hits?: string[];
  qemu_files?: string[];
  genymotion_files?: string[];
  emulator_build?: boolean | null;
  phone_type?: number | null;
  sim_state?: number | null;
  network_operator?: string;
  has_telephony?: boolean | null;
  sensor_count?: number | null;
  has_accelerometer?: boolean | null;
  has_gyroscope?: boolean | null;
  feature_sensor_desync?: number | null;
  gl?: UjiankuGlInfo | null;
  vm_packages?: string[];
  cloner_packages?: string[];
  root_packages?: string[];
  hook_packages?: string[];
  source_dir?: string | null;
  files_dir?: string | null;
  data_dir?: string | null;
  uid?: number | null;
  user_id?: number | null;
  source_dir_suspicious?: boolean | null;
  files_dir_suspicious?: boolean | null;
  su_paths?: string[];
  test_keys?: boolean | null;
  rooted?: boolean | null;
  xposed_class?: boolean | null;
  hook_map_hits?: string[];
  dev_options?: boolean | null;
  adb_enabled?: boolean | null;
  accessibility_services?: string[];
  battery?: UjiankuBatteryInfo | null;
  kernel_version?: string | null;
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
  /**
   * Raw device-integrity snapshot (APK v11) reported to `/app/preflight`.
   * Never rejects: unavailable checks arrive as `null`, not as "clean".
   */
  collectSignals(): Promise<UjiankuDeviceSignals>;
  /**
   * Samples the accelerometer and returns per-axis variance plus the number of
   * distinct vectors. Native clamps `target` to 20..500 and `timeoutMs` to
   * 1000..15000, and requires both arguments to be passed explicitly.
   * Resolves `null` when there is no accelerometer or registration fails.
   */
  probeAccelerometer(target?: number, timeoutMs?: number): Promise<AccelStats | null>;
  /**
   * Generates a fresh AndroidKeyStore EC P-256 key whose hardware attestation
   * certificate embeds `nonce`, then signs `message` with that key (APK v17).
   * Rejects when AndroidKeyStore cannot create or use the hardware key.
   */
  createKeyAttestation(nonce: string, message: string): Promise<KeyAttestationProof>;
  addListener(
    eventName: "onUserLeavesActivity",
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
