import type { AccelStats, DeviceCheckMode, DeviceSignals } from "@ujianku/shared";

/**
 * Server-side device risk scoring (owner decision 8 Dec 2026).
 *
 * The raw snapshot is client-controlled, so this module is pure and defensive:
 * every signal is tri-state (true/false when the check ran, null when the OS
 * refused, absent when the client did not collect it). A missing check is NEVER
 * treated as clean: the family it belongs to gets a small absent-evidence
 * penalty instead. The final decision is a weighted score grouped into capped
 * families plus a few explicit hard-block combinations that are unambiguous.
 */
export interface DeviceRiskInput {
  signals: DeviceSignals;
  accel: AccelStats | null;
  mode: DeviceCheckMode;
  signatureValid: boolean;
}

export type DeviceRiskDecision = "ALLOW" | "ALLOW_FLAGGED" | "BLOCK";

export interface DeviceRiskResult {
  score: number;
  flags: string[];
  families: Record<string, number>;
  hardBlock: boolean;
  decision: DeviceRiskDecision;
}

type FamilyName =
  | "emulator_props"
  | "emulator_behavior"
  | "emulator_hw"
  | "container"
  | "virtual_env"
  | "root"
  | "hooking"
  | "weak_context";

interface FamilyCounter {
  total: number;
  evidence: boolean;
}

/** Order is stable so the monitor and tests see deterministic family keys. */
const FAMILY_ORDER: FamilyName[] = [
  "emulator_props",
  "emulator_behavior",
  "emulator_hw",
  "container",
  "virtual_env",
  "root",
  "hooking",
  "weak_context",
];

/** One noisy family must not dominate the whole score. */
const FAMILY_CAPS: Record<FamilyName, number> = {
  emulator_props: 45,
  emulator_behavior: 40,
  emulator_hw: 25,
  container: 60,
  virtual_env: 55,
  root: 40,
  hooking: 50,
  weak_context: 12,
};

/** Added once per family whose evidence keys were all absent from the payload. */
const ABSENT_FAMILY_PENALTY = 3;
/** A family counts as "strong" when its capped total reaches this value. */
const STRONG_FAMILY_MIN = 15;

const THRESHOLDS: Record<DeviceCheckMode, { flag: number; block: number }> = {
  LONGGAR: { flag: 30, block: 70 },
  SEIMBANG: { flag: 20, block: 55 },
  KETAT: { flag: 12, block: 40 },
};

const NATIVE_BRIDGE_PATTERN = /houdini|ndk_translation|qemu/i;
const GL_SOFTWARE_PATTERN = /swiftshader|emulator|goldfish|llvmpipe/i;
const KERNEL_VERSION_PATTERN = /Linux version (\d+)\.(\d+)/;
const ANDROID_RELEASE_PATTERN = /^(\d+)/;
const ARM_ABI_PATTERN = /arm/i;

/**
 * Accessibility services that are legitimate assistive tools. Anything else is
 * flagged for the teacher, never blocked. Keep this allowlist tiny on purpose.
 */
const ASSISTIVE_PACKAGES = new Set([
  "com.google.android.marvin.talkback",
  "com.android.talkback",
  "com.samsung.android.accessibility.talkback",
  "com.android.switchaccess",
  "com.google.android.accessibility.switchaccess",
  "com.google.android.accessibility.voiceaccess",
  "com.google.android.accessibility.selecttospeak",
]);

/** Root evidence flags; the route maps these to the legacy `ROOT` blocker. */
export const ROOT_RISK_FLAGS: readonly string[] = [
  "su_binary",
  "root_package",
  "rooted",
  "test_keys",
];

/**
 * Emulator/container/virtual-environment flags. The route maps these to the
 * legacy `EMULATOR` blocker when the risk decision blocks the device.
 */
export const EMULATOR_RISK_FLAGS: readonly string[] = [
  "x86_abi",
  "native_bridge",
  "mixed_abi",
  "build_hits",
  "fingerprint_incoherent",
  "first_api_anomaly",
  "emulator_build",
  "accel_constant",
  "feature_sensor_desync",
  "gl_software",
  "missing_accel",
  "qemu_files",
  "genymotion_files",
  "no_telephony",
  "no_sim",
  "cloner_package",
  "source_dir_suspicious",
  "files_dir_suspicious",
  "user_id_not_zero",
  "vm_package",
  "kernel_mismatch",
];

/** True when root/CA should be blocked instead of only warned about. */
export function wantRootOrCaBlock(mode: DeviceCheckMode): boolean {
  return mode !== "LONGGAR";
}

export function hasRootRiskFlag(flags: readonly string[]): boolean {
  return flags.some((flag) => ROOT_RISK_FLAGS.includes(flag));
}

export function hasEmulatorRiskFlag(flags: readonly string[]): boolean {
  return flags.some((flag) => EMULATOR_RISK_FLAGS.includes(flag));
}

/**
 * Emulator flags strong enough to justify telling the student "emulator/VM".
 * Weak hardware context (no SIM, no telephony, software GL, missing sensor) is
 * excluded so a rooted WiFi-only tablet is not also accused of being an emulator.
 */
export const EMULATOR_STRONG_FLAGS: readonly string[] = [
  "x86_abi",
  "native_bridge",
  "mixed_abi",
  "build_hits",
  "fingerprint_incoherent",
  "first_api_anomaly",
  "accel_constant",
  "feature_sensor_desync",
  "qemu_files",
  "genymotion_files",
  "cloner_package",
  "source_dir_suspicious",
  "files_dir_suspicious",
  "user_id_not_zero",
  "vm_package",
  "kernel_mismatch",
];

export function hasEmulatorStrongFlag(flags: readonly string[]): boolean {
  return flags.some((flag) => EMULATOR_STRONG_FLAGS.includes(flag));
}

function hasItems(value: string[] | undefined): boolean {
  return Array.isArray(value) && value.length > 0;
}

function isKnownAssistivePackage(serviceId: string): boolean {
  const packageName = serviceId.split("/")[0]?.trim().toLowerCase() ?? "";
  return ASSISTIVE_PACKAGES.has(packageName);
}

function androidReleaseMajor(release: string | undefined): number | null {
  if (release === undefined) {
    return null;
  }
  const match = ANDROID_RELEASE_PATTERN.exec(release.trim());
  const majorText = match?.[1];
  return majorText ? Number(majorText) : null;
}

export function evaluateDeviceRisk(input: DeviceRiskInput): DeviceRiskResult {
  const signals = input.signals;
  const accel = input.accel;
  const flags = new Set<string>();
  const familyCounters: Record<FamilyName, FamilyCounter> = {
    emulator_props: { total: 0, evidence: false },
    emulator_behavior: { total: 0, evidence: false },
    emulator_hw: { total: 0, evidence: false },
    container: { total: 0, evidence: false },
    virtual_env: { total: 0, evidence: false },
    root: { total: 0, evidence: false },
    hooking: { total: 0, evidence: false },
    weak_context: { total: 0, evidence: false },
  };
  const add = (family: FamilyName, flag: string, weight: number): void => {
    flags.add(flag);
    familyCounters[family].total += weight;
  };

  // Evidence presence is tracked separately from a positive finding: a key with
  // value `null` means the check ran but the OS refused to answer, which counts
  // as "collected" (no absent-evidence penalty) yet adds no weight.
  familyCounters.emulator_props.evidence =
    signals.build !== undefined ||
    signals.abis !== undefined ||
    signals.native_bridge !== undefined;
  familyCounters.emulator_behavior.evidence =
    signals.sensor_count !== undefined ||
    signals.feature_sensor_desync !== undefined ||
    accel !== null;
  familyCounters.emulator_hw.evidence =
    signals.qemu_files !== undefined ||
    signals.genymotion_files !== undefined ||
    signals.phone_type !== undefined;
  familyCounters.container.evidence =
    signals.source_dir !== undefined ||
    signals.files_dir !== undefined ||
    signals.user_id !== undefined;
  familyCounters.virtual_env.evidence =
    signals.vm_packages !== undefined || signals.root_packages !== undefined;
  familyCounters.root.evidence =
    signals.su_paths !== undefined ||
    signals.root_packages !== undefined ||
    signals.test_keys !== undefined;
  familyCounters.hooking.evidence =
    signals.xposed_class !== undefined ||
    signals.hook_map_hits !== undefined ||
    signals.hook_packages !== undefined;
  familyCounters.weak_context.evidence =
    signals.dev_options !== undefined ||
    signals.adb_enabled !== undefined ||
    signals.accessibility_services !== undefined;

  // emulator_props
  if (signals.x86_abi === true) {
    add("emulator_props", "x86_abi", 35);
  }
  const bridge = signals.native_bridge;
  if (bridge !== undefined) {
    const bridgeText = bridge.bridge;
    const bridgeByName = typeof bridgeText === "string" && NATIVE_BRIDGE_PATTERN.test(bridgeText);
    if (bridge.enabled === true || bridgeByName) {
      add("emulator_props", "native_bridge", 20);
    }
  }
  if (signals.mixed_abi === true) {
    add("emulator_props", "mixed_abi", 10);
  }
  if (hasItems(signals.build_hits)) {
    add("emulator_props", "build_hits", 12);
  }
  if (signals.fingerprint_coherent === false) {
    add("emulator_props", "fingerprint_incoherent", 15);
  }
  if (signals.first_api_level_anomaly === true) {
    add("emulator_props", "first_api_anomaly", 18);
  }
  if (signals.emulator_build === true) {
    add("emulator_props", "emulator_build", 8);
  }

  // emulator_behavior
  const accelConstant =
    accel !== null &&
    accel.samples >= 30 &&
    (accel.distinct <= 1 ||
      (accel.variance_x === 0 && accel.variance_y === 0 && accel.variance_z === 0));
  if (accelConstant) {
    add("emulator_behavior", "accel_constant", 30);
  }
  const desync = signals.feature_sensor_desync;
  if (typeof desync === "number" && desync > 0) {
    add("emulator_behavior", "feature_sensor_desync", 10);
  }
  const rendererText = `${signals.gl?.vendor ?? ""} ${signals.gl?.renderer ?? ""}`;
  if (GL_SOFTWARE_PATTERN.test(rendererText)) {
    add("emulator_behavior", "gl_software", 12);
  }
  if (signals.has_accelerometer === false) {
    add("emulator_behavior", "missing_accel", 10);
  }

  // emulator_hw
  if (hasItems(signals.qemu_files)) {
    add("emulator_hw", "qemu_files", 15);
  }
  if (hasItems(signals.genymotion_files)) {
    add("emulator_hw", "genymotion_files", 15);
  }
  if (signals.phone_type === 0) {
    add("emulator_hw", "no_telephony", 6);
  }
  if (signals.sim_state === 1) {
    add("emulator_hw", "no_sim", 4);
  }

  // container
  if (hasItems(signals.cloner_packages)) {
    add("container", "cloner_package", 40);
  }
  if (signals.source_dir_suspicious === true) {
    add("container", "source_dir_suspicious", 25);
  }
  if (signals.files_dir_suspicious === true) {
    add("container", "files_dir_suspicious", 20);
  }
  if (typeof signals.user_id === "number" && signals.user_id > 0) {
    add("container", "user_id_not_zero", 20);
  }

  // virtual_env
  if (hasItems(signals.vm_packages)) {
    add("virtual_env", "vm_package", 35);
  }
  if (hasItems(signals.root_packages)) {
    add("virtual_env", "root_package", 25);
  }
  const kernelMatch =
    typeof signals.kernel_version === "string"
      ? KERNEL_VERSION_PATTERN.exec(signals.kernel_version)
      : null;
  if (kernelMatch !== null) {
    const kernelMajorText = kernelMatch[1];
    const kernelMajor = kernelMajorText ? Number(kernelMajorText) : Number.NaN;
    const releaseMajor = androidReleaseMajor(signals.build?.android_release);
    // Conservative: a modern device can run a 4.19 kernel, so only a claimed
    // release of 7 or older on a 5.x+ kernel is treated as incoherent.
    if (
      releaseMajor !== null &&
      releaseMajor <= 7 &&
      Number.isFinite(kernelMajor) &&
      kernelMajor >= 5
    ) {
      add("virtual_env", "kernel_mismatch", 12);
    }
  }

  // root
  if (hasItems(signals.su_paths)) {
    add("root", "su_binary", 25);
  }
  if (hasItems(signals.root_packages)) {
    add("root", "root_package", 30);
  }
  if (signals.rooted === true) {
    add("root", "rooted", 8);
  }
  if (signals.test_keys === true) {
    add("root", "test_keys", 8);
  }

  // hooking
  if (signals.xposed_class === true) {
    add("hooking", "xposed_class", 40);
  }
  // Both hook signals share the `hook_maps` flag: mapped hook libraries and an
  // installed Xposed/LSPosed manager prove the same thing, so they score once.
  if (hasItems(signals.hook_map_hits) || hasItems(signals.hook_packages)) {
    add("hooking", "hook_maps", 25);
  }

  // weak_context
  if (signals.dev_options === true) {
    add("weak_context", "dev_options", 4);
  }
  if (signals.adb_enabled === true) {
    add("weak_context", "adb_enabled", 4);
  }
  const accessibility = signals.accessibility_services;
  if (Array.isArray(accessibility) && accessibility.some((id) => !isKnownAssistivePackage(id))) {
    add("weak_context", "accessibility_unknown", 4);
  }

  const families: Record<string, number> = {};
  let familyScore = 0;
  let strongFamilies = 0;
  for (const name of FAMILY_ORDER) {
    const counter = familyCounters[name];
    const raw = counter.evidence ? counter.total : counter.total + ABSENT_FAMILY_PENALTY;
    const total = Math.min(FAMILY_CAPS[name], raw);
    families[name] = total;
    familyScore += total;
    if (total >= STRONG_FAMILY_MIN) {
      strongFamilies += 1;
    }
  }

  // Negative signals only apply after the family totals: a genuine phone should
  // be able to reach 0 even though some absent checks added a small penalty.
  let adjustment = 0;
  const phoneType = signals.phone_type;
  const networkOperator = signals.network_operator;
  if (
    typeof phoneType === "number" &&
    phoneType >= 1 &&
    typeof networkOperator === "string" &&
    networkOperator.trim().length > 0
  ) {
    adjustment -= 8;
  }
  if (
    accel !== null &&
    accel.distinct >= 20 &&
    Math.max(accel.variance_x, accel.variance_y, accel.variance_z) >= 0.001
  ) {
    adjustment -= 10;
  }
  if (signals.fingerprint_coherent === true) {
    adjustment -= 6;
  }
  if (
    signals.x86_abi === false &&
    Array.isArray(signals.abis) &&
    signals.abis.some((abi) => ARM_ABI_PATTERN.test(abi))
  ) {
    adjustment -= 8;
  }
  const score = Math.max(0, Math.round(familyScore + adjustment));

  const flagList = Array.from(flags);
  const hasFlag = (flag: string): boolean => flags.has(flag);
  const hardBlock =
    !input.signatureValid ||
    hasFlag("x86_abi") ||
    (hasFlag("cloner_package") &&
      (hasFlag("source_dir_suspicious") ||
        hasFlag("files_dir_suspicious") ||
        hasFlag("user_id_not_zero"))) ||
    (hasFlag("vm_package") &&
      (hasFlag("root_package") || hasFlag("xposed_class") || hasFlag("source_dir_suspicious"))) ||
    (hasFlag("accel_constant") &&
      (hasFlag("build_hits") || hasFlag("fingerprint_incoherent") || hasFlag("native_bridge"))) ||
    (input.mode !== "LONGGAR" && (hasFlag("su_binary") || hasFlag("root_package")));

  const thresholds = THRESHOLDS[input.mode];
  const decision: DeviceRiskDecision =
    hardBlock || (score >= thresholds.block && strongFamilies >= 2)
      ? "BLOCK"
      : score >= thresholds.flag
        ? "ALLOW_FLAGGED"
        : "ALLOW";

  return {
    score,
    flags: flagList,
    families,
    hardBlock,
    decision,
  };
}
