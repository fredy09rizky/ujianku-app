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
const KERNEL_VERSION_PATTERN = /(?:Linux version\s+)?(\d+)\.(\d+)/i;
const KERNEL_ANDROID_LABEL_PATTERN = /android[_-]?(\d{1,2})/i;
const ANDROID_RELEASE_PATTERN = /^(\d+)/;
const ARM_ABI_PATTERN = /arm/i;

/** A kernel that names a different Android generation is near-proof of a VM. */
const KERNEL_LABEL_MISMATCH_WEIGHT = 40;
/** Claimed Android <= 9 running a 5.x+ kernel (impossible on real hardware). */
const KERNEL_MAJOR_MISMATCH_WEIGHT = 12;
/**
 * Android 7 or older claiming a 4.9+ kernel. Android 7 shipped with 3.x/4.4
 * kernels; 4.9 arrived with Android 8/9. Virtual containers often leak the host
 * kernel (e.g. Android 7.1 guest on a OnePlus 5T Android 9 kernel 4.9.112), so
 * this is a strong-ish flag, but still only a flag (custom ROMs exist).
 */
const KERNEL_VINTAGE_MISMATCH_WEIGHT = 20;
/** Java `Build.*` must match the native property store; a mismatch means spoofing. */
const PLATFORM_PROP_MISMATCH_WEIGHT = 45;
/** Property names that only virtual-Android/container frameworks define. */
const VM_PROP_HIT_WEIGHT = 45;
/** Vendor/system fingerprint disagreeing with `Build` (GSI/custom ROM = flag only). */
const VENDOR_FINGERPRINT_MISMATCH_WEIGHT = 20;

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
  "platform_prop_mismatch",
  "vm_prop_hit",
  "kernel_vintage_mismatch",
  "vendor_fingerprint_mismatch",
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
  "platform_prop_mismatch",
  "vm_prop_hit",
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

/**
 * Strength of the kernel-vs-Android contradiction (0 = no evidence).
 *
 * Virtual Android engines such as Virtual Master/VPhoneOS/VMOS+ share the host
 * kernel, so `/proc/version` (and often `os.version`) can announce a different
 * Android generation than `Build.VERSION.RELEASE` (e.g. claimed Android 9 on
 * `6.6.30-android15-...`). Two conservative rules are used:
 * - the kernel string names an Android generation at least 2 versions away;
 * - a claimed Android 9 (or older) device reports a 5.x+ kernel, which no real
 *   device of that era ever shipped.
 */
function kernelMismatchWeight(
  kernelVersion: string | null | undefined,
  releaseMajor: number | null,
): number {
  if (typeof kernelVersion !== "string" || kernelVersion.length === 0 || releaseMajor === null) {
    return 0;
  }
  const labelMatch = KERNEL_ANDROID_LABEL_PATTERN.exec(kernelVersion);
  const labelText = labelMatch?.[1];
  const kernelAndroid = labelText ? Number(labelText) : null;
  if (
    kernelAndroid !== null &&
    Number.isFinite(kernelAndroid) &&
    Math.abs(kernelAndroid - releaseMajor) >= 2
  ) {
    return KERNEL_LABEL_MISMATCH_WEIGHT;
  }
  const versionMatch = KERNEL_VERSION_PATTERN.exec(kernelVersion);
  const kernelMajorText = versionMatch?.[1];
  const kernelMajor = kernelMajorText ? Number(kernelMajorText) : Number.NaN;
  if (Number.isFinite(kernelMajor) && releaseMajor <= 9 && kernelMajor >= 5) {
    return KERNEL_MAJOR_MISMATCH_WEIGHT;
  }
  return 0;
}

/**
 * Android 7 or older on a 4.9+ kernel. Android 7 devices shipped 3.10/3.18/4.4
 * kernels; 4.9 became common with Android 8/9. A VMOS+ Android 7.1.2 guest leaked
 * its host's `4.9.112-perf+` kernel, which no genuine Android 7 build would use.
 * Flag only (custom ROMs could theoretically do this).
 */
function kernelVintageMismatch(
  kernelCandidates: readonly string[],
  releaseMajor: number | null,
): boolean {
  if (releaseMajor === null || releaseMajor > 7) {
    return false;
  }
  for (const kernel of kernelCandidates) {
    const versionMatch = KERNEL_VERSION_PATTERN.exec(kernel);
    const majorText = versionMatch?.[1];
    const minorText = versionMatch?.[2];
    const major = majorText ? Number(majorText) : Number.NaN;
    const minor = minorText ? Number(minorText) : Number.NaN;
    if (Number.isFinite(major) && Number.isFinite(minor)) {
      if (major > 4 || (major === 4 && minor >= 9)) {
        return true;
      }
    }
  }
  return false;
}

function normalizeSignal(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

/**
 * How many identifying values from the native property store disagree with the
 * Java `Build.*` values. `Build` is populated from these properties on a genuine
 * device, so a container that hooks `Build` (VMOS+/VirtualApp-style) usually
 * leaves at least one mismatch here. Returns 0 when either side is missing.
 */
function platformPropMismatchCount(signals: DeviceSignals): number {
  const build = signals.build;
  const platform = signals.platform;
  if (!build || !platform) {
    return 0;
  }
  let mismatches = 0;
  const pairs: ReadonlyArray<readonly [string | undefined, string | undefined]> = [
    [platform.model, build.model],
    [platform.manufacturer, build.manufacturer],
    [platform.brand, build.brand],
    [platform.device, build.device],
    [platform.product, build.product],
    [platform.fingerprint, build.fingerprint],
    [platform.release, build.android_release],
  ];
  for (const [propertyValue, buildValue] of pairs) {
    if (
      propertyValue !== undefined &&
      buildValue !== undefined &&
      normalizeSignal(propertyValue) !== normalizeSignal(buildValue)
    ) {
      mismatches += 1;
    }
  }
  if (
    typeof platform.sdk_int === "number" &&
    typeof build.sdk_int === "number" &&
    platform.sdk_int !== build.sdk_int
  ) {
    mismatches += 1;
  }
  return mismatches;
}

/**
 * Brands that share one build tree. Xiaomi ships Redmi and Poco devices from the
 * same tree, so `Build.BRAND` and a vendor fingerprint may legitimately disagree
 * on the label while describing the exact same phone.
 */
const BRAND_FAMILIES: Record<string, string> = {
  xiaomi: "xiaomi",
  redmi: "xiaomi",
  poco: "xiaomi",
};

function brandFamily(brand: string): string {
  return BRAND_FAMILIES[brand] ?? brand;
}

/**
 * Device codenames on a real vendor fingerprint may carry a region/product
 * suffix (`m51` -> `m51nsxx`, `gust` -> `gust_id`). A shared stem of at least
 * three characters is the same device; unrelated codenames still differ.
 */
function deviceCodenamesMatch(left: string, right: string): boolean {
  if (left === right) {
    return true;
  }
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  return shorter.length >= 3 && longer.startsWith(shorter);
}

/** Extract brand/device from a standard build fingerprint. */
function fingerprintIdentity(value: string | undefined): { brand: string; device: string } | null {
  if (!value) {
    return null;
  }
  const parts = value.trim().split("/");
  if (parts.length < 3) {
    return null;
  }
  const brand = parts[0]?.trim().toLowerCase();
  const device = parts[2]?.split(":")[0]?.trim().toLowerCase();
  if (!brand || !device) {
    return null;
  }
  return { brand, device };
}

/**
 * A vendor/system/odm fingerprint that describes a DIFFERENT device than the
 * claimed one. Only a full disagreement counts (brand family AND codename):
 * real firmware often keeps the same device but writes another brand label
 * (Xiaomi/Redmi) or appends a region suffix to the codename, and a GSI/custom
 * ROM legitimately replaces the system fingerprint. Flag-only, never a block.
 */
function vendorFingerprintMismatch(signals: DeviceSignals): boolean {
  const platform = signals.platform;
  const build = signals.build;
  if (!platform || !build) {
    return false;
  }
  const claimBrand = normalizeSignal(build.brand);
  const claimDevice = normalizeSignal(build.device);
  if (!claimBrand || !claimDevice) {
    return false;
  }
  const candidates = [
    platform.system_fingerprint,
    platform.vendor_fingerprint,
    platform.odm_fingerprint,
  ];
  for (const candidate of candidates) {
    const identity = fingerprintIdentity(candidate);
    if (!identity) {
      continue;
    }
    const brandMismatch = brandFamily(identity.brand) !== brandFamily(claimBrand);
    const deviceMismatch = !deviceCodenamesMatch(identity.device, claimDevice);
    if (brandMismatch && deviceMismatch) {
      return true;
    }
  }
  return false;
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
    signals.vm_packages !== undefined ||
    signals.root_packages !== undefined ||
    signals.platform !== undefined ||
    signals.vm_prop_hits !== undefined;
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
  // APK v13+: native property store vs Java Build (spoof detection) and
  // VM-specific property names. Both are unambiguous, so they also hard-block.
  const platformMismatches = platformPropMismatchCount(signals);
  if (platformMismatches > 0) {
    add("virtual_env", "platform_prop_mismatch", PLATFORM_PROP_MISMATCH_WEIGHT);
  }
  if (hasItems(signals.vm_prop_hits)) {
    add("virtual_env", "vm_prop_hit", VM_PROP_HIT_WEIGHT);
  }
  const releaseMajorForKernel = androidReleaseMajor(signals.build?.android_release);
  const kernelCandidates = [signals.kernel_version, signals.os_version].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  let kernelLabelMismatch = false;
  let kernelMajorMismatch = false;
  for (const kernel of kernelCandidates) {
    const weight = kernelMismatchWeight(kernel, releaseMajorForKernel);
    if (weight === KERNEL_LABEL_MISMATCH_WEIGHT) {
      kernelLabelMismatch = true;
    } else if (weight === KERNEL_MAJOR_MISMATCH_WEIGHT) {
      kernelMajorMismatch = true;
    }
  }
  if (kernelLabelMismatch) {
    add("virtual_env", "kernel_mismatch", KERNEL_LABEL_MISMATCH_WEIGHT);
  } else if (kernelMajorMismatch) {
    add("virtual_env", "kernel_mismatch", KERNEL_MAJOR_MISMATCH_WEIGHT);
  }
  if (kernelVintageMismatch(kernelCandidates, releaseMajorForKernel)) {
    add("virtual_env", "kernel_vintage_mismatch", KERNEL_VINTAGE_MISMATCH_WEIGHT);
  }
  if (vendorFingerprintMismatch(signals)) {
    add("virtual_env", "vendor_fingerprint_mismatch", VENDOR_FINGERPRINT_MISMATCH_WEIGHT);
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
  // They are suppressed only for the new APK v13+ spoof/container signals:
  // VMOS+ shares the real phone's SIM/sensors/battery, so a spoofed guest would
  // otherwise cancel its own platform/kernel evidence with honest-device credits.
  const containerEvidence = [
    "platform_prop_mismatch",
    "vm_prop_hit",
    "kernel_vintage_mismatch",
    "vendor_fingerprint_mismatch",
  ].some((flag) => flags.has(flag));
  let adjustment = 0;
  const phoneType = signals.phone_type;
  const networkOperator = signals.network_operator;
  if (
    !containerEvidence &&
    typeof phoneType === "number" &&
    phoneType >= 1 &&
    typeof networkOperator === "string" &&
    networkOperator.trim().length > 0
  ) {
    adjustment -= 8;
  }
  if (
    !containerEvidence &&
    accel !== null &&
    accel.distinct >= 20 &&
    Math.max(accel.variance_x, accel.variance_y, accel.variance_z) >= 0.001
  ) {
    adjustment -= 10;
  }
  if (!containerEvidence && signals.fingerprint_coherent === true) {
    adjustment -= 6;
  }
  if (
    !containerEvidence &&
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
    // APK v13+: `Build.*` disagreeing with the native property store, or a
    // property name only VM/container frameworks set, is direct spoof evidence.
    // No genuine phone produces either, so it blocks in every mode.
    platformMismatches > 0 ||
    hasFlag("vm_prop_hit") ||
    // APK v13 retest (11 Dec 2026): VMOS+ Android 7.1.2 spoofed its whole Java
    // Build class AND its getprop values, so `platform_prop_mismatch` did not
    // fire. It still leaked the host's 4.9.112 kernel (kernel_vintage_mismatch)
    // and a feature/sensor desync. That pair is VM behaviour, not a plausible
    // genuine Android 7 phone (flag only outside LONGGAR).
    (input.mode !== "LONGGAR" &&
      hasFlag("kernel_vintage_mismatch") &&
      (hasFlag("feature_sensor_desync") ||
        hasFlag("accel_constant") ||
        hasFlag("fingerprint_incoherent"))) ||
    // Some Virtual-Android containers hide the host kernel, root binaries and
    // their own package, but they still cannot make a spoofed fingerprint, a
    // sensor feature/HAL mismatch and a missing accelerometer agree. The owner's
    // 9 Dec 2026 Virtual Master retest produced exactly this triplet (score 19),
    // which the score thresholds alone would only flag, so the combination is
    // treated as strong evidence outside LONGGAR.
    (input.mode !== "LONGGAR" &&
      hasFlag("fingerprint_incoherent") &&
      hasFlag("feature_sensor_desync") &&
      hasFlag("missing_accel")) ||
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
