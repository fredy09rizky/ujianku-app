package expo.modules.ujiankucore

import android.app.Activity
import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioManager
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.GLES20
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.telephony.TelephonyManager
import android.util.Base64
import android.view.KeyEvent
import android.view.Window
import android.view.WindowManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.Signature
import java.security.cert.X509Certificate
import java.security.spec.ECGenParameterSpec
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Result strings returned by [UjiankuCoreModule.startExamKiosk]. */
private const val KIOSK_PINNED = "PINNED"
private const val KIOSK_ALREADY_PINNED = "ALREADY_PINNED"
/** The pin request was issued; the student must still confirm the system dialog. */
private const val KIOSK_REQUESTED = "REQUESTED"
private const val KIOSK_NOT_SUPPORTED = "NOT_SUPPORTED"
private const val KIOSK_NO_ACTIVITY = "NO_ACTIVITY"

/**
 * Name of the compiled string resource holding the release certificate hash.
 * Written at build time by `plugins/with-apk-signature-hash.js`.
 */
private const val EXPECTED_SIGNATURE_RESOURCE = "ujianku_expected_apk_signature_sha256"

/** AndroidKeyStore alias replaced for every hardware-attestation proof. */
private const val ATTESTATION_KEY_ALIAS = "ujianku-attestation"

/** How often the JS-visible window state is sampled while the exam guard is on. */
private const val WINDOW_GUARD_INTERVAL_MS = 750L

/** SharedPreferences key that survives an app crash while the exam audio is muted. */
private const val AUDIO_PREFS = "ujianku_exam_audio"
private const val KEY_AUDIO_SAVED = "saved"
private const val KEY_VOLUME_MUSIC = "music"
private const val KEY_VOLUME_RING = "ring"
private const val KEY_VOLUME_NOTIFICATION = "notification"
private const val KEY_RINGER_MODE = "ringer_mode"

/**
 * AudioManager.MODE_RINGTONE is the numeric mode used by the telephony stack for
 * an incoming ringing call. It is referenced numerically because the constant is
 * deprecated on newer SDK levels while still being reported on devices.
 */
private const val AUDIO_MODE_RINGTONE = 1

/**
 * Interruption filter saved before an exam enabled "Jangan Ganggu". Kept in
 * SharedPreferences so a process death during the exam can restore it when the
 * app is opened again.
 */
private const val DND_PREFS = "ujianku_exam_dnd"
private const val KEY_DND_FILTER = "previous_filter"

/** Volume keys are swallowed through a Window.Callback wrapper while an exam runs. */
private class GuardedWindowCallback(
  private val delegate: Window.Callback,
  private val blocked: () -> Boolean,
) : Window.Callback by delegate {
  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (blocked() && isVolumeKey(event.keyCode)) {
      return true
    }
    return delegate.dispatchKeyEvent(event)
  }
}

private fun isVolumeKey(keyCode: Int): Boolean {
  return keyCode == KeyEvent.KEYCODE_VOLUME_UP ||
    keyCode == KeyEvent.KEYCODE_VOLUME_DOWN ||
    keyCode == KeyEvent.KEYCODE_VOLUME_MUTE
}

/**
 * Known root-management packages (audit #77). Magisk hides itself by default, so
 * this is one extra signal and not a guarantee.
 */
private val KNOWN_ROOT_MANAGER_PACKAGES = listOf(
  "com.topjohnwu.magisk",
  "io.github.huskydg.magisk",
  "com.koushikdutta.superuser",
  "com.thirdparty.superuser",
  "eu.chainfire.supersu",
  "com.noshufou.android.su",
  "com.kingroot.kinguser",
  "com.zachspong.temprootremovejb",
  "com.ramdroid.appquarantine",
)

/** Raw-signal payload version; must equal `DeviceSignals.v` in the shared contract. */
private const val SIGNAL_VERSION = 1

/** The server schema caps every reported string at 160 characters. */
private const val SIGNAL_STRING_MAX_CHARS = 160

/** Accelerometer probe bounds, so a broken or hostile JS call cannot hang a phone. */
private const val ACCEL_MIN_SAMPLES = 20
private const val ACCEL_MAX_SAMPLES = 500
private const val ACCEL_MIN_TIMEOUT_MS = 1000L
private const val ACCEL_MAX_TIMEOUT_MS = 15000L
private const val ACCEL_EXTRA_WAIT_MS = 2000L

/** /proc reads are capped so the collector stays fast on every device. */
private const val MAPS_READ_CAP = 200_000
private const val KERNEL_READ_CAP = 300
private const val ACCESSIBILITY_MAX_ENTRIES = 20

/** `getprop` dump is capped; only derived values/keys are sent to the server. */
private const val PROPS_READ_CAP = 96_000
private const val PROPS_WAIT_MS = 1500L
private const val VM_PROP_HIT_MAX = 8

/**
 * Property-store keys that expose the real platform behind a virtual container.
 * A container that hooks the Java `Build` class (smali/Xposed-style) usually
 * leaves these native properties untouched, so they disagree with `Build.*`.
 */
private val PLATFORM_PROP_KEYS = listOf(
  "ro.product.model" to "model",
  "ro.product.manufacturer" to "manufacturer",
  "ro.product.brand" to "brand",
  "ro.product.device" to "device",
  "ro.product.name" to "product",
  "ro.build.fingerprint" to "fingerprint",
  "ro.build.version.sdk" to "sdk_int",
  "ro.build.version.release" to "release",
  "ro.product.board" to "board",
  "ro.board.platform" to "board_platform",
  "ro.hardware" to "hardware",
  "ro.boot.hardware" to "boot_hardware",
  "ro.boot.bootloader" to "bootloader",
  "ro.build.host" to "build_host",
  "ro.build.user" to "build_user",
  "ro.build.version.security_patch" to "security_patch",
  "ro.system.build.fingerprint" to "system_fingerprint",
  "ro.vendor.build.fingerprint" to "vendor_fingerprint",
  "ro.odm.build.fingerprint" to "odm_fingerprint",
)

/**
 * Keywords that only virtual-Android/container frameworks put in property names
 * or values. Deliberately specific ("virtual" alone appears in harmless props).
 */
private val VM_PROP_KEYWORDS = listOf(
  "vmos",
  "vphone",
  "redroid",
  "waydroid",
  "celadon",
  "genymotion",
  "virtualapp",
  "virtual_app",
  "virtualxposed",
)

/**
 * Emulator-only keywords scanned across the `Build.*` fields. Bare "unknown" is
 * intentionally absent: several genuine vendor ROMs carry it in the fingerprint
 * and matching it produced false positives.
 */
private val EMULATOR_BUILD_KEYWORDS = listOf(
  "generic",
  "emulator",
  "goldfish",
  "ranchu",
  "vbox",
  "genymotion",
  "sdk_gphone",
  "google_sdk",
  "nox",
  "bignox",
  "bluestacks",
  "memu",
  "ldplayer",
  "droid4x",
  "andy",
  "qemu",
  "android_x86",
)

/** Extra vendor keywords for the low-weight [UjiankuCoreModule.isEmulator] heuristic. */
private val EMULATOR_VENDOR_KEYWORDS = listOf(
  "nox",
  "bignox",
  "bluestacks",
  "memu",
  "ldplayer",
  "droid4x",
  "qemu",
  "vbox",
  "genymotion",
)

/** Emulator artifact paths from the blueprint (modern images rarely create them). */
private val QEMU_FILE_PATHS = listOf(
  "/dev/qemu_pipe",
  "/dev/socket/qemud",
  "/dev/goldfish_pipe",
  "/sys/qemu_trace",
  "/system/bin/qemu-props",
  "/system/lib/libc_malloc_debug_qemu.so",
)

private val GENYMOTION_FILE_PATHS = listOf(
  "/dev/socket/genyd",
  "/dev/socket/baseband_genyd",
)

/** Virtual-Android containers (VMOS, VPhoneOS) and app cloners. */
private val VM_PACKAGES = listOf(
  "com.vmos.pro",
  "com.vmos.glb",
  "com.vmos.android",
  "com.vphoneos.titan",
  "com.gaga.vphone",
  "com.smartgaga.android",
  "com.clone.android.dual.space",
)

private val CLONER_PACKAGES = listOf(
  "com.lbe.parallel.intl",
  "com.lbe.parallel",
  "com.parallel.space.pro",
  "com.parallel.space.lite",
  "io.va.exposed",
  "io.va.exposed66",
  "com.oasisfeng.island",
)

private val ROOT_PACKAGES = listOf(
  "com.topjohnwu.magisk",
  "io.github.huskydg.magisk",
  "eu.chainfire.supersu",
  "com.koushikdutta.superuser",
  "com.thirdparty.superuser",
  "com.kingroot.kinguser",
  "com.noshufou.android.su",
)

private val HOOK_PACKAGES = listOf(
  "de.robv.android.xposed.installer",
  "org.lsposed.manager",
  "org.lsposed.lspatch",
)

/** Paths that point at a root manager or a working `su`/busybox binary. */
private val SU_FILE_PATHS = listOf(
  "/system/bin/su",
  "/system/xbin/su",
  "/sbin/su",
  "/su/bin/su",
  "/vendor/bin/su",
  "/system/sd/xbin/su",
  "/data/local/xbin/su",
  "/data/local/bin/su",
  "/system/bin/busybox",
  "/system/xbin/busybox",
  "/data/adb/magisk",
  "/data/adb/ksu",
  "/data/adb/ksud",
)

/** Substrings in /proc/self/maps that only hooking/instrumentation frameworks inject. */
private val HOOK_MAP_KEYWORDS = listOf(
  "xposed",
  "edxposed",
  "lsposed",
  "lspatch",
  "riru",
  "zygisk",
  "sandhook",
  "whale",
  "epic",
  "dobby",
  "frida",
  "gum-js-loop",
)

/**
 * System-feature vs HAL-sensor pairs. Heart-rate and step-counter features are
 * excluded: they are often absent from real phones' feature list and would only
 * add noise.
 */
private val FEATURE_SENSOR_PAIRS = listOf(
  PackageManager.FEATURE_SENSOR_ACCELEROMETER to Sensor.TYPE_ACCELEROMETER,
  PackageManager.FEATURE_SENSOR_GYROSCOPE to Sensor.TYPE_GYROSCOPE,
  PackageManager.FEATURE_SENSOR_COMPASS to Sensor.TYPE_MAGNETIC_FIELD,
  PackageManager.FEATURE_SENSOR_LIGHT to Sensor.TYPE_LIGHT,
  PackageManager.FEATURE_SENSOR_PROXIMITY to Sensor.TYPE_PROXIMITY,
  PackageManager.FEATURE_SENSOR_BAROMETER to Sensor.TYPE_PRESSURE,
)

/** Official fingerprint layout: brand/product/device:release/id/incremental:type/tags. */
private val FINGERPRINT_PATTERN =
  Regex("^([^/]+)/([^/]+)/([^:]+):([^/]+)/([^/]+)/([^:]+):([^/]+)/(.+)$")

private const val XPOSED_BRIDGE_CLASS = "de.robv.android.xposed.XposedBridge"

class UjiankuCoreModule : Module() {
  /** Main-thread sampler for the window guard; null while the guard is stopped. */
  private var windowGuardHandler: Handler? = null
  private var windowGuardRunnable: Runnable? = null
  /** Last emitted snapshot, so JS only sees real changes (plus the first one). */
  private var lastWindowSnapshot: Map<String, Any?>? = null
  /** True between onResume and onPause of the host activity. */
  private var activityResumed = false
  /** Last moment a phone call was observed (epoch millis), so JS can exempt it. */
  private var lastCallAtMs = 0L
  /** True while this exam session muted the volumes. */
  private var examAudioMuted = false
  /** True while volume keys are swallowed (APK v9, U18). */
  private var volumeKeysBlocked = false
  /** Window callback replaced while volume keys are blocked, so it can be restored. */
  private var originalWindowCallback: Window.Callback? = null
  private var guardedActivity: Activity? = null
  /** True while this exam session set the Do Not Disturb filter to NONE. */
  private var dndSilenced = false

  override fun definition() = ModuleDefinition {
    Name("UjiankuCore")

    // Emitted when the user tries to leave the exam activity (home / recents / gesture).
    // The JS layer turns this into an EXIT_FORCED audit event.
    Events("onUserLeavesActivity", "onWindowState")

    OnUserLeavesActivity {
      sendEvent("onUserLeavesActivity")
    }

    OnActivityEntersForeground {
      activityResumed = true
      // If a previous process died while the exam had muted the phone or changed
      // Do Not Disturb, restore it now. During a running exam the flags are true
      // and these are no-ops.
      restoreLeftoverAudio()
      restoreLeftoverDnd()
    }

    OnActivityEntersBackground {
      activityResumed = false
    }

    OnDestroy {
      stopWindowGuard()
      stopDndSilence()
      setVolumeKeysBlocked(false)
      stopExamAudio()
    }

    Function("isEmulator") {
      isEmulator()
    }

    Function("isRooted") {
      isRooted()
    }

    /**
     * True when a user-installed CA certificate is present.
     *
     * Throws (rejects the JS promise) when the keystore cannot be read, instead
     * of pretending the device is clean (audit #76).
     */
    Function("hasUserCa") {
      hasUserCa()
    }

    Function("isInMultiWindowMode") {
      val activity = appContext.currentActivity ?: return@Function false
      activity.isInMultiWindowMode
    }

    /** True when the exam activity is currently in picture-in-picture. */
    Function("isInPictureInPictureMode") {
      val activity = appContext.currentActivity ?: return@Function false
      activity.isInPictureInPictureMode
    }

    /** True when the exam activity's window currently has input focus. */
    Function("isWindowFocused") {
      val activity = appContext.currentActivity ?: return@Function false
      activity.window?.decorView?.hasWindowFocus() ?: false
    }

    /**
     * Starts emitting `onWindowState` snapshots roughly every 750 ms until
     * [stopWindowGuard] is called. The snapshot is only re-emitted when it
     * changes, so the JS layer can react to transitions without polling.
     */
    Function("startWindowGuard") {
      startWindowGuard()
    }

    Function("stopWindowGuard") {
      stopWindowGuard()
    }

    /**
     * Lowers media/notification/ring volume for the exam and remembers the old
     * values. Best effort: Android may refuse silent ringer mode without special
     * Do Not Disturb access, but media/notification volume still drops.
     */
    Function("startExamAudio") {
      startExamAudio()
    }

    /** Restores the volumes saved by [startExamAudio]. Safe to call repeatedly. */
    Function("stopExamAudio") {
      stopExamAudio()
    }

    /**
     * Swallows the physical volume keys while enabled (APK v9, U18). Returning
     * true from `dispatchKeyEvent` stops both the volume change and the system
     * volume panel, which used to steal window focus and look like a floating app.
     */
    Function("setVolumeKeysBlocked") { enabled: Boolean ->
      setVolumeKeysBlocked(enabled)
    }

    /** True when the student granted Android's "Jangan Ganggu" special access. */
    Function("hasDndAccess") {
      hasDndAccess()
    }

    /** Opens the system screen that grants Do Not Disturb access. */
    Function("openDndAccessSettings") {
      openDndAccessSettings()
    }

    /**
     * Sets the interruption filter to NONE and remembers the previous one. Calls
     * and notifications are silenced only when the access was granted; returns
     * false otherwise (the app then keeps the v8 volume fallback).
     */
    Function("startDndSilence") {
      startDndSilence()
    }

    /** Restores the interruption filter saved by [startDndSilence]. */
    Function("stopDndSilence") {
      stopDndSilence()
    }

    Function("isDndSilenceActive") {
      dndSilenced
    }

    /** Epoch millis of the last observed phone call, 0 when none was observed. */
    Function("getLastCallAt") {
      lastCallAtMs.toDouble()
    }

    /**
     * Verifies the app's signing certificate against the hash compiled into
     * native resources. Takes no argument on purpose: a hash supplied by the JS
     * layer could be patched (audit #73).
     */
    Function("apkSignatureValid") {
      apkSignatureValid()
    }

    Function("getDeviceFingerprint") {
      deviceFingerprint()
    }

    /**
     * Opens the floating internet panel. Returns false on Android < 10, where the
     * only alternative is the full Settings app (audit #79).
     */
    Function("openInternetPanel") {
      openInternetPanel()
    }

    /**
     * Requests Android screen pinning (lock task) for the current activity.
     * Returns one of: PINNED, ALREADY_PINNED, NOT_SUPPORTED, NO_ACTIVITY.
     *
     * Without Device Owner / MDM this shows the system "pin this screen?" prompt.
     * If the user declines, the screen is NOT pinned — Android does not allow an
     * ordinary app to force it.
     */
    Function("startExamKiosk") {
      startExamKiosk()
    }

    /** Releases lock task mode when the exam ends. Safe to call when not pinned. */
    Function("stopExamKiosk") {
      stopExamKiosk()
    }

    /** True when the activity is currently in lock task (pinned) mode. */
    Function("isKioskActive") {
      isKioskActive()
    }

    /**
     * True when the app is whitelisted for lock task by a Device Owner, which means
     * pinning can be entered without the confirmation prompt and cannot be cancelled
     * by the student.
     */
    Function("isKioskWhitelisted") {
      isKioskWhitelisted()
    }

    Function("keepScreenOn") { enabled: Boolean ->
      setKeepScreenOn(enabled)
    }

    /**
     * Raw device-integrity snapshot for the server-side risk score (APK v11).
     * Resolves to a map even when individual probes are unavailable; it never
     * rejects, because a failed check must not look like a clean device.
     */
    AsyncFunction<Map<String, Any?>>("collectSignals") {
      collectSignals()
    }

    /**
     * Samples the accelerometer and reports per-axis variance plus the number of
     * distinct vectors. Resolves null when the sensor is missing or registration
     * fails; a constant vector is a risk signal for the server, not a hard block.
     */
    AsyncFunction("probeAccelerometer") { target: Int, timeoutMs: Int ->
      probeAccelerometer(target, timeoutMs)
    }

    /**
     * Hardware key attestation (APK v17). Generates a fresh EC P-256 key in
     * AndroidKeyStore whose attestation certificate embeds [nonce], then signs
     * [message] with that key. Rejects when the hardware keystore cannot
     * produce a key; the JS layer maps that to an integrity error without
     * exposing the raw exception.
     */
    AsyncFunction("createKeyAttestation") { nonce: String, message: String ->
      createKeyAttestation(nonce, message)
    }
  }

  private fun applicationContext(): Context? {
    return appContext.reactContext ?: appContext.currentActivity?.applicationContext
  }

  private fun activity(): Activity? {
    return appContext.currentActivity
  }

  private fun isEmulator(): Boolean {
    val fingerprint = Build.FINGERPRINT.lowercase(Locale.US)
    val model = Build.MODEL.lowercase(Locale.US)
    val product = Build.PRODUCT.lowercase(Locale.US)
    val hardware = Build.HARDWARE.lowercase(Locale.US)
    val brand = Build.BRAND.lowercase(Locale.US)
    val device = Build.DEVICE.lowercase(Locale.US)
    val manufacturer = Build.MANUFACTURER.lowercase(Locale.US)
    // Deliberately NOT matching "unknown": several genuine vendor ROMs carry it
    // in Build.FINGERPRINT and would be blocked as emulators (false positive).
    if (fingerprint.startsWith("generic") || fingerprint.contains("emulator")) {
      return true
    }
    if (model.contains("google_sdk") || model.contains("emulator") || model.contains("android sdk built for")) {
      return true
    }
    if (product.contains("sdk") || product.contains("emulator") || product.contains("simulator") || product.contains("vbox") || product.contains("goldfish") || product.contains("ranchu")) {
      return true
    }
    if (hardware.contains("goldfish") || hardware.contains("ranchu") || hardware.contains("vbox")) {
      return true
    }
    if (brand.startsWith("generic") || device.startsWith("generic") || manufacturer.contains("genymotion")) {
      return true
    }
    // Third-party emulators/containers put their vendor name in Build.* but not
    // always in the fingerprint. Still a heuristic; the server weights it low.
    val vendorHaystack = listOf(fingerprint, model, product, hardware, brand, device, manufacturer)
      .joinToString(" ")
    return EMULATOR_VENDOR_KEYWORDS.any { keyword -> vendorHaystack.contains(keyword) }
  }

  private fun isRooted(): Boolean {
    if (Build.TAGS?.contains("test-keys") == true) {
      return true
    }
    val paths = listOf(
      "/system/app/Superuser.apk",
      "/sbin/su",
      "/system/bin/su",
      "/system/xbin/su",
      "/data/local/xbin/su",
      "/data/local/bin/su",
      "/system/sd/xbin/su",
      "/system/bin/failsafe/su",
      "/data/local/su",
      "/su/bin/su",
      "/sbin/.magisk",
      "/data/adb/magisk",
      "/data/adb/modules",
    )
    for (path in paths) {
      if (File(path).exists()) {
        return true
      }
    }
    // Path checks above are unreadable for a normal app on modern Android, so
    // also look for the manager app by package name (audit #77). Magisk hides
    // itself by default, but a student who renamed the package still has to keep
    // a working "su"; the manager package is the cheapest extra signal we can get.
    if (hasPackage(KNOWN_ROOT_MANAGER_PACKAGES)) {
      return true
    }
    val path = System.getenv("PATH") ?: return false
    for (entry in path.split(":")) {
      if (entry.isNotBlank() && File(entry, "su").exists()) {
        return true
      }
    }
    return false
  }

  /** True when any of the given package names is installed and visible to us. */
  private fun hasPackage(packages: List<String>): Boolean {
    val context = applicationContext() ?: return false
    val manager = context.packageManager
    for (name in packages) {
      try {
        @Suppress("DEPRECATION")
        manager.getPackageInfo(name, 0)
        return true
      } catch (_: PackageManager.NameNotFoundException) {
        // Not installed under this name; keep looking.
      } catch (_: Throwable) {
        // Some OEM builds throw SecurityException instead; treat as unknown.
      }
    }
    return false
  }

  /**
   * Result of the user-CA check.
   *
   * Audit #76: the old signature returned `false` on any exception, so a broken
   * keystore lookup looked exactly like "no certificate installed" and the check
   * could die silently. Now a failure is reported separately so the server can
   * record it instead of assuming the device is clean.
   */
  private fun hasUserCa(): Boolean {
    val keyStore = try {
      KeyStore.getInstance("AndroidCAStore")
    } catch (_: Throwable) {
      throw IllegalStateException("CA_USER_CHECK_UNAVAILABLE")
    }
    return try {
      keyStore.load(null, null)
      val aliases = keyStore.aliases()
      var found = false
      while (aliases.hasMoreElements()) {
        val alias = aliases.nextElement()
        if (alias.startsWith("user:")) {
          found = true
          break
        }
      }
      found
    } catch (_: Throwable) {
      // Reaching here means the store exists but cannot be read: we genuinely do
      // not know whether a user CA is present, and that is not the same as "none".
      throw IllegalStateException("CA_USER_CHECK_UNAVAILABLE")
    }
  }

  private fun normalizedHash(value: String): String {
    return value.replace(":", "").replace(" ", "").lowercase()
  }

  /**
   * Expected release certificate fingerprint, read from a compiled resource
   * rather than from JavaScript.
   *
   * Audit #73: when the expected hash arrives as a JS argument, patching the
   * Hermes bytecode lets a modified APK pass its own signature check. Resources
   * are compiled into the APK, so changing one requires re-signing — which
   * changes the certificate and defeats the purpose.
   *
   * Returns an empty string when the build did not inject the value, which makes
   * [apkSignatureValid] fail closed on release builds.
   */
  private fun expectedSignatureHash(): String {
    val context = applicationContext() ?: return ""
    return try {
      val id = context.resources.getIdentifier(
        EXPECTED_SIGNATURE_RESOURCE,
        "string",
        context.packageName
      )
      if (id == 0) {
        ""
      } else {
        normalizedHash(context.getString(id))
      }
    } catch (_: Throwable) {
      ""
    }
  }

  private fun apkSignatureValid(): Boolean {
    val context = applicationContext() ?: return false
    val debuggable = (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
    if (debuggable) {
      // Development builds are self-signed by Expo/EAS and can never match the
      // release certificate hash, so signature verification is skipped there
      // (see README §13). Release builds always verify for real.
      return true
    }
    val expected = expectedSignatureHash()
    if (expected.isEmpty()) {
      // Fail closed: a release APK built without the hash is not trustworthy.
      return false
    }
    return try {
      installedSigningCertificates(context).any { signature ->
        val digest = MessageDigest.getInstance("SHA-256").digest(signature)
        val hex = digest.joinToString("") { byte -> "%02x".format(byte) }
        hex == expected
      }
    } catch (_: Throwable) {
      false
    }
  }

  /**
   * Signing certificates of this APK.
   *
   * API 28+ checks the rotation history (so a key-rotated APK still verifies) and
   * the current signers; older releases use the deprecated `signatures` field.
   */
  @Suppress("DEPRECATION")
  private fun installedSigningCertificates(context: Context): List<ByteArray> {
    val packageName = context.packageName
    val certificates = mutableListOf<ByteArray>()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val info = context.packageManager.getPackageInfo(
        packageName,
        PackageManager.GET_SIGNING_CERTIFICATES,
      )
      val signingInfo = info.signingInfo
      signingInfo?.signingCertificateHistory?.forEach { signature ->
        certificates.add(signature.toByteArray())
      }
      signingInfo?.apkContentsSigners?.forEach { signature ->
        certificates.add(signature.toByteArray())
      }
    } else {
      val info = context.packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES)
      info.signatures?.forEach { signature ->
        certificates.add(signature.toByteArray())
      }
    }
    return certificates
  }

  private fun deviceFingerprint(): String {
    val context = applicationContext() ?: return ""
    val androidId = try {
      Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID) ?: "unknown"
    } catch (_: Throwable) {
      "unknown"
    }
    val material = listOf(
      Build.MODEL,
      Build.MANUFACTURER,
      androidId
    ).joinToString("|")
    val digest = MessageDigest.getInstance("SHA-256").digest(material.toByteArray(Charsets.UTF_8))
    return digest.joinToString("") { byte -> "%02x".format(byte) }
  }

  /**
   * Generates a new AndroidKeyStore EC P-256 key with [nonce] as the hardware
   * attestation challenge and signs [message] with it. The previous alias is
   * deleted first so every proof uses a fresh key and certificate chain.
   * Returns base64url (unpadded) DER certificates and DER ECDSA signature.
   *
   * Intentionally lets Keystore failures propagate: the JS layer converts any
   * failure into a fixed Indonesian integrity message and never shows raw
   * exception text.
   */
  private fun createKeyAttestation(nonce: String, message: String): Map<String, Any?> {
    require(nonce.isNotEmpty()) { "Attestation nonce is empty" }
    require(message.isNotEmpty()) { "Attestation message is empty" }

    val keyStore = KeyStore.getInstance("AndroidKeyStore")
    keyStore.load(null)
    if (keyStore.containsAlias(ATTESTATION_KEY_ALIAS)) {
      keyStore.deleteEntry(ATTESTATION_KEY_ALIAS)
    }

    val generator = KeyPairGenerator.getInstance(
      KeyProperties.KEY_ALGORITHM_EC,
      "AndroidKeyStore",
    )
    val spec = KeyGenParameterSpec.Builder(
      ATTESTATION_KEY_ALIAS,
      KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY,
    )
      .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
      .setDigests(KeyProperties.DIGEST_SHA256)
      .setAttestationChallenge(nonce.toByteArray(Charsets.UTF_8))
      .setUserAuthenticationRequired(false)
      .build()
    generator.initialize(spec)
    generator.generateKeyPair()

    val chain = keyStore.getCertificateChain(ATTESTATION_KEY_ALIAS)
      ?: throw IllegalStateException("Attestation certificate chain is missing")
    if (chain.isEmpty() || chain.size > 8) {
      throw IllegalStateException("Unexpected attestation chain length")
    }
    val flags = Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
    val certificates = chain.map { certificate ->
      val x509 = certificate as? X509Certificate
        ?: throw IllegalStateException("Attestation certificate is not X.509")
      Base64.encodeToString(x509.encoded, flags)
    }

    val privateKey = keyStore.getKey(ATTESTATION_KEY_ALIAS, null) as? PrivateKey
      ?: throw IllegalStateException("Attestation private key is missing")
    val signer = Signature.getInstance("SHA256withECDSA")
    signer.initSign(privateKey)
    signer.update(message.toByteArray(Charsets.UTF_8))
    val signature = Base64.encodeToString(signer.sign(), flags)

    return mapOf(
      "chain" to certificates,
      "signature" to signature,
    )
  }

  /**
   * Opens the system internet panel.
   *
   * Android 10 (Q) introduced `Settings.Panel.ACTION_INTERNET_CONNECTIVITY`, a
   * floating panel that does not push our activity to the background. On older
   * versions the only option is the full Settings app, which backgrounds us and
   * would register a false "left the exam" event (audit #79). There we return
   * false and let the JS layer show text instructions instead of navigating away.
   */
  private fun openInternetPanel(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      return false
    }
    val intent = Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)
    val current = activity()
    if (current != null) {
      return try {
        current.startActivity(intent)
        true
      } catch (_: Throwable) {
        false
      }
    }
    val context = applicationContext() ?: return false
    return try {
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    } catch (_: Throwable) {
      false
    }
  }

  private fun kioskWhitelisted(current: Activity): Boolean {
    return try {
      val dpm = current.getSystemService(Context.DEVICE_POLICY_SERVICE)
        as? android.app.admin.DevicePolicyManager ?: return false
      dpm.isLockTaskPermitted(current.packageName)
    } catch (_: Throwable) {
      false
    }
  }

  private fun startExamKiosk(): String {
    val current = activity() ?: return KIOSK_NO_ACTIVITY
    return try {
      if (isKioskActive()) {
        return KIOSK_ALREADY_PINNED
      }
      // startLockTask() throws when the device policy forbids pinning and the
      // user is not allowed to confirm it. Without Device Owner this shows the
      // system confirmation dialog; declining leaves the screen unpinned.
      // The dialog is asynchronous: lock-task mode only becomes active after the
      // student confirms, so report REQUESTED instead of claiming NOT_SUPPORTED
      // (which used to trigger a 60 s cooldown and made the re-pin feel stuck).
      current.startLockTask()
      if (isKioskActive()) KIOSK_PINNED else KIOSK_REQUESTED
    } catch (_: Throwable) {
      KIOSK_NOT_SUPPORTED
    }
  }

  private fun stopExamKiosk() {
    val current = activity() ?: return
    try {
      if (isKioskActive()) {
        current.stopLockTask()
      }
    } catch (_: Throwable) {
      // Nothing to release.
    }
  }

  private fun isKioskActive(): Boolean {
    val context = applicationContext() ?: return false
    return try {
      val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
      } else {
        @Suppress("DEPRECATION")
        am.isInLockTaskMode
      }
    } catch (_: Throwable) {
      false
    }
  }

  private fun isKioskWhitelisted(): Boolean {
    val current = activity() ?: return false
    return kioskWhitelisted(current)
  }

  /**
   * Samples the window state on the main thread while the exam is in front.
   * A null activity means the host is between activities; nothing is emitted and
   * the next valid sample is forced out so JS never keeps a stale snapshot.
   */
  private fun emitWindowSnapshot() {
    val current = activity()
    if (current == null) {
      lastWindowSnapshot = null
      return
    }
    if (!activityResumed && current.window?.decorView?.hasWindowFocus() == true) {
      // The module may have been attached after the host activity resumed, so the
      // lifecycle hook never fired. A focused window proves we are foreground.
      activityResumed = true
    }
    val audioManager = audioManager()
    val inCall = audioManager != null && isPhoneCallActive(audioManager)
    if (inCall) {
      lastCallAtMs = System.currentTimeMillis()
    }
    val snapshot: Map<String, Any?> = mapOf(
      "multi_window" to current.isInMultiWindowMode,
      "pip" to current.isInPictureInPictureMode,
      "focused" to (current.window?.decorView?.hasWindowFocus() ?: false),
      "resumed" to activityResumed,
      "in_call" to inCall,
      // Double keeps the JS bridge conversion unambiguous (epoch millis still fit).
      "last_call_at" to lastCallAtMs.toDouble(),
    )
    if (snapshot == lastWindowSnapshot) {
      return
    }
    lastWindowSnapshot = snapshot
    sendEvent("onWindowState", snapshot)
  }

  private fun startWindowGuard() {
    if (windowGuardRunnable != null) {
      return
    }
    val handler = Handler(Looper.getMainLooper())
    val runnable = object : Runnable {
      override fun run() {
        try {
          emitWindowSnapshot()
        } catch (_: Throwable) {
          // A destroyed/recreated activity must never crash the exam screen.
        }
        handler.postDelayed(this, WINDOW_GUARD_INTERVAL_MS)
      }
    }
    windowGuardHandler = handler
    windowGuardRunnable = runnable
    lastWindowSnapshot = null
    handler.post(runnable)
  }

  private fun stopWindowGuard() {
    val handler = windowGuardHandler
    val runnable = windowGuardRunnable
    if (handler != null && runnable != null) {
      handler.removeCallbacks(runnable)
    }
    windowGuardHandler = null
    windowGuardRunnable = null
    lastWindowSnapshot = null
  }

  private fun audioManager(): AudioManager? {
    val context = applicationContext() ?: return null
    return context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  }

  private fun audioPrefs(): SharedPreferences? {
    val context = applicationContext() ?: return null
    return context.getSharedPreferences(AUDIO_PREFS, Context.MODE_PRIVATE)
  }

  /** True while a call is ringing, active, or a VoIP call is running. */
  private fun isPhoneCallActive(manager: AudioManager): Boolean {
    return try {
      val mode = manager.mode
      mode == AudioManager.MODE_IN_CALL ||
        mode == AudioManager.MODE_IN_COMMUNICATION ||
        mode == AUDIO_MODE_RINGTONE
    } catch (_: Throwable) {
      false
    }
  }

  private fun startExamAudio() {
    val manager = audioManager() ?: return
    val prefs = audioPrefs() ?: return
    if (examAudioMuted || prefs.getBoolean(KEY_AUDIO_SAVED, false)) {
      examAudioMuted = true
      return
    }
    try {
      prefs
        .edit()
        .putBoolean(KEY_AUDIO_SAVED, true)
        .putInt(KEY_VOLUME_MUSIC, manager.getStreamVolume(AudioManager.STREAM_MUSIC))
        .putInt(KEY_VOLUME_RING, manager.getStreamVolume(AudioManager.STREAM_RING))
        .putInt(
          KEY_VOLUME_NOTIFICATION,
          manager.getStreamVolume(AudioManager.STREAM_NOTIFICATION),
        )
        .putInt(KEY_RINGER_MODE, manager.ringerMode)
        .apply()
    } catch (_: Throwable) {
      return
    }
    examAudioMuted = true
    // Each stream is independent: a vendor ROM may refuse one and accept others.
    try {
      manager.setStreamVolume(AudioManager.STREAM_MUSIC, 0, 0)
    } catch (_: Throwable) {
      // Keep going; the other streams still drop.
    }
    try {
      manager.setStreamVolume(AudioManager.STREAM_RING, 0, 0)
    } catch (_: Throwable) {
      // Some ROMs require Do Not Disturb access for ringer changes.
    }
    try {
      manager.setStreamVolume(AudioManager.STREAM_NOTIFICATION, 0, 0)
    } catch (_: Throwable) {
      // Same restriction as the ringer stream.
    }
    try {
      manager.ringerMode = AudioManager.RINGER_MODE_SILENT
    } catch (_: Throwable) {
      // Not fatal: media/notification volume is already lowered.
    }
  }

  private fun stopExamAudio() {
    val prefs = audioPrefs() ?: return
    if (!prefs.getBoolean(KEY_AUDIO_SAVED, false)) {
      examAudioMuted = false
      return
    }
    val manager = audioManager()
    if (manager != null) {
      try {
        manager.setStreamVolume(
          AudioManager.STREAM_MUSIC,
          prefs.getInt(KEY_VOLUME_MUSIC, manager.getStreamVolume(AudioManager.STREAM_MUSIC)),
          0,
        )
      } catch (_: Throwable) {
        // Best effort.
      }
      try {
        manager.setStreamVolume(
          AudioManager.STREAM_RING,
          prefs.getInt(KEY_VOLUME_RING, manager.getStreamVolume(AudioManager.STREAM_RING)),
          0,
        )
      } catch (_: Throwable) {
        // Best effort.
      }
      try {
        manager.setStreamVolume(
          AudioManager.STREAM_NOTIFICATION,
          prefs.getInt(
            KEY_VOLUME_NOTIFICATION,
            manager.getStreamVolume(AudioManager.STREAM_NOTIFICATION),
          ),
          0,
        )
      } catch (_: Throwable) {
        // Best effort.
      }
      try {
        manager.ringerMode = prefs.getInt(KEY_RINGER_MODE, manager.ringerMode)
      } catch (_: Throwable) {
        // Best effort.
      }
    }
    prefs.edit().clear().apply()
    examAudioMuted = false
  }

  /** Restores audio left muted by a previous process (app killed during exam). */
  private fun restoreLeftoverAudio() {
    if (examAudioMuted) {
      return
    }
    val prefs = audioPrefs() ?: return
    if (prefs.getBoolean(KEY_AUDIO_SAVED, false)) {
      stopExamAudio()
    }
  }

  private fun notificationManager(): NotificationManager? {
    val context = applicationContext() ?: return null
    return context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
  }

  private fun dndPrefs(): SharedPreferences? {
    val context = applicationContext() ?: return null
    return context.getSharedPreferences(DND_PREFS, Context.MODE_PRIVATE)
  }

  private fun hasDndAccess(): Boolean {
    val manager = notificationManager() ?: return false
    return try {
      manager.isNotificationPolicyAccessGranted
    } catch (_: Throwable) {
      false
    }
  }

  private fun openDndAccessSettings() {
    val context = applicationContext() ?: return
    val intent = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      context.startActivity(intent)
    } catch (_: Throwable) {
      // Some OEM ROMs hide the screen; the student can grant it from Settings.
    }
  }

  private fun startDndSilence(): Boolean {
    val manager = notificationManager() ?: return false
    val prefs = dndPrefs() ?: return false
    if (dndSilenced) {
      return true
    }
    if (!hasDndAccess()) {
      return false
    }
    return try {
      prefs.edit().putInt(KEY_DND_FILTER, manager.currentInterruptionFilter).apply()
      manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE)
      dndSilenced = true
      true
    } catch (_: Throwable) {
      false
    }
  }

  private fun stopDndSilence() {
    val prefs = dndPrefs()
    val saved = prefs?.getInt(KEY_DND_FILTER, -1) ?: -1
    dndSilenced = false
    if (saved < 0) {
      return
    }
    val manager = notificationManager()
    if (manager != null && hasDndAccess()) {
      try {
        manager.setInterruptionFilter(saved)
      } catch (_: Throwable) {
        // Access may have been revoked mid-exam; the phone then keeps the filter
        // the student chose, which is safer than guessing.
      }
    }
    prefs?.edit()?.remove(KEY_DND_FILTER)?.apply()
  }

  /** Restores Do Not Disturb left changed by a previous process. */
  private fun restoreLeftoverDnd() {
    if (dndSilenced) {
      return
    }
    val prefs = dndPrefs() ?: return
    if (prefs.contains(KEY_DND_FILTER)) {
      stopDndSilence()
    }
  }

  private fun setVolumeKeysBlocked(enabled: Boolean) {
    val current = activity()
    val window = current?.window
    if (enabled) {
      if (volumeKeysBlocked || current == null || window == null) {
        volumeKeysBlocked = enabled
        return
      }
      val callback = window.callback
      // Never wrap our own wrapper twice, and never remove React Native's callback.
      if (callback != null && callback !is GuardedWindowCallback) {
        originalWindowCallback = callback
        guardedActivity = current
        window.callback = GuardedWindowCallback(callback) { volumeKeysBlocked }
      }
      volumeKeysBlocked = true
      return
    }
    volumeKeysBlocked = false
    val original = originalWindowCallback
    val guarded = guardedActivity
    originalWindowCallback = null
    guardedActivity = null
    if (original != null && guarded != null && window != null && window.callback is GuardedWindowCallback) {
      window.callback = original
    }
  }

  private fun setKeepScreenOn(enabled: Boolean) {
    val current = activity() ?: return
    try {
      if (enabled) {
        current.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      } else {
        current.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
    } catch (_: Throwable) {
      // Non-fatal.
    }
  }

  // ---------------------------------------------------------------------------
  // Raw device-integrity signals (APK v11, server-side risk score)
  // ---------------------------------------------------------------------------

  /**
   * Collects the raw snapshot reported to `/app/preflight`.
   *
   * Fast by design: no network, no package enumeration, ~24 direct `<queries>`
   * lookups, two capped /proc reads and one 1x1 EGL pbuffer probe. Every section
   * is isolated: an OS refusal becomes `null` (check unavailable, NOT clean) or,
   * for list fields the server schema forbids to be null, an empty list, so one
   * broken probe never invalidates the whole payload.
   */
  private fun collectSignals(): Map<String, Any?> {
    val result = linkedMapOf<String, Any?>(
      "v" to SIGNAL_VERSION,
      "collected_at" to System.currentTimeMillis(),
    )
    val context = applicationContext()

    try {
      collectBuildSignals(result)
    } catch (_: Throwable) {
      // Build fields are static; a failure here leaves the section absent.
    }
    try {
      collectEmulatorArtifacts(result)
    } catch (_: Throwable) {
      // Lists default to empty inside the helper.
    }
    try {
      collectTelephonySignals(result, context)
    } catch (_: Throwable) {
      // Fields default to null inside the helper.
    }
    try {
      collectSensorSignals(result, context)
    } catch (_: Throwable) {
      // Fields default to null inside the helper.
    }
    result["emulator_build"] = try {
      isEmulator()
    } catch (_: Throwable) {
      null
    }
    result["gl"] = glStrings()
    try {
      collectPackageSignals(result, context?.packageManager)
    } catch (_: Throwable) {
      // Package lists default to empty inside the helper.
    }
    try {
      collectSandboxSignals(result, context)
    } catch (_: Throwable) {
      // Fields default to null inside the helper.
    }
    try {
      collectRootSignals(result)
    } catch (_: Throwable) {
      // Fields default to null inside the helper.
    }
    try {
      collectHookSignals(result)
    } catch (_: Throwable) {
      // Fields default to null inside the helper.
    }
    try {
      collectSettingsSignals(result, context)
    } catch (_: Throwable) {
      // Fields default to null inside the helper.
    }
    try {
      // APK v13+: native property store vs `Build.*` coherence (VM/container
      // spoofing) plus `os.version`. Read-only and best effort.
      collectPlatformSignals(result)
    } catch (_: Throwable) {
      // Absence is reported as "no data", never as clean.
    }
    result["battery"] = try {
      batterySnapshot(context)
    } catch (_: Throwable) {
      null
    }
    result["kernel_version"] = try {
      capString(readTextCapped("/proc/version", KERNEL_READ_CAP))
    } catch (_: Throwable) {
      null
    }
    return result
  }

  private fun collectBuildSignals(result: MutableMap<String, Any?>) {
    try {
      // The schema allows these fields to be omitted but not null, so an empty
      // or unavailable Build value is left out instead of sent as null.
      val buildInfo = linkedMapOf<String, Any?>()
      capString(Build.FINGERPRINT)?.let { value -> buildInfo["fingerprint"] = value }
      capString(Build.MODEL)?.let { value -> buildInfo["model"] = value }
      capString(Build.MANUFACTURER)?.let { value -> buildInfo["manufacturer"] = value }
      capString(Build.BRAND)?.let { value -> buildInfo["brand"] = value }
      capString(Build.DEVICE)?.let { value -> buildInfo["device"] = value }
      capString(Build.PRODUCT)?.let { value -> buildInfo["product"] = value }
      capString(Build.HARDWARE)?.let { value -> buildInfo["hardware"] = value }
      capString(Build.BOARD)?.let { value -> buildInfo["board"] = value }
      capString(Build.HOST)?.let { value -> buildInfo["host"] = value }
      capString(Build.TAGS)?.let { value -> buildInfo["tags"] = value }
      capString(Build.TYPE)?.let { value -> buildInfo["type"] = value }
      capString(Build.ID)?.let { value -> buildInfo["id"] = value }
      capString(Build.VERSION.RELEASE)?.let { value -> buildInfo["android_release"] = value }
      buildInfo["sdk_int"] = Build.VERSION.SDK_INT
      result["build"] = buildInfo
    } catch (_: Throwable) {
      // The fields come from static Build.* values; they cannot realistically fail.
    }

    result["fingerprint_coherent"] = try {
      fingerprintCoherent()
    } catch (_: Throwable) {
      null
    }

    val firstApiLevel = try {
      sysprop("ro.product.first_api_level")?.toIntOrNull()?.takeIf { level -> level > 0 }
    } catch (_: Throwable) {
      null
    }
    result["first_api_level"] = firstApiLevel
    result["first_api_level_anomaly"] = firstApiLevel?.let { level -> level > Build.VERSION.SDK_INT }

    val abis = try {
      Build.SUPPORTED_ABIS.toList()
    } catch (_: Throwable) {
      emptyList()
    }
    result["abis"] = abis
    // The shipped APK is ARM-only, so no ARM ABI means an x86 device translating
    // (emulator) — a strong signal, but still a heuristic. An empty list means the
    // build could not be read at all, so report "unavailable" instead of claiming
    // x86 (that would hard-block a genuine phone on a transient failure).
    result["x86_abi"] = if (abis.isEmpty()) null else abis.none { abi -> abi.startsWith("arm") }
    result["mixed_abi"] = if (abis.isEmpty()) {
      null
    } else {
      abis.any { abi -> abi.startsWith("x86") } && abis.any { abi -> abi.startsWith("arm") }
    }

    result["native_bridge"] = try {
      nativeBridgeInfo()
    } catch (_: Throwable) {
      mapOf(
        "isa_arm" to null,
        "isa_arm64" to null,
        "bridge" to null,
        "enabled" to null,
      )
    }

    result["build_hits"] = try {
      buildHits()
    } catch (_: Throwable) {
      emptyList()
    }
  }

  /**
   * Reads the native property store (`getprop`) and reports a bounded subset of
   * values plus the names of properties that only VM/container frameworks set.
   *
   * `android.os.Build` is plain Java state and virtual-Android containers can
   * hook it; the native property table is a separate source. Comparing the two
   * server-side exposes spoofed devices without trusting a single boolean here.
   * Only property names are returned for VM hits; raw values never leave the
   * device except the short platform fields the server needs for the comparison.
   */
  private fun collectPlatformSignals(result: MutableMap<String, Any?>) {
    result["os_version"] = try {
      capString(System.getProperty("os.version"))
    } catch (_: Throwable) {
      null
    }

    val props = readSystemProperties() ?: return
    if (props.isEmpty()) {
      return
    }

    val platform = linkedMapOf<String, Any?>()
    for ((propKey, field) in PLATFORM_PROP_KEYS) {
      val raw = props[propKey]?.trim()?.takeIf { it.isNotEmpty() } ?: continue
      if (field == "sdk_int") {
        raw.toIntOrNull()?.let { value -> platform[field] = value }
      } else {
        capString(raw)?.let { value -> platform[field] = value }
      }
    }
    if (platform.isNotEmpty()) {
      result["platform"] = platform
    }

    val hits = linkedSetOf<String>()
    for ((key, value) in props) {
      val haystack = "$key=$value".lowercase(Locale.US)
      if (VM_PROP_KEYWORDS.any { token -> haystack.contains(token) }) {
        hits.add(key.take(64))
        if (hits.size >= VM_PROP_HIT_MAX) {
          break
        }
      }
    }
    if (hits.isNotEmpty()) {
      result["vm_prop_hits"] = hits.toList()
    }
  }

  private fun readSystemProperties(): Map<String, String>? {
    var process: java.lang.Process? = null
    try {
      process = try {
        Runtime.getRuntime().exec(arrayOf("/system/bin/getprop"))
      } catch (_: Throwable) {
        Runtime.getRuntime().exec(arrayOf("getprop"))
      }
    } catch (_: Throwable) {
      return null
    }
    val proc = process ?: return null
    return try {
      val output = StringBuilder()
      proc.inputStream.bufferedReader().use { reader ->
        val buffer = CharArray(4096)
        while (output.length < PROPS_READ_CAP) {
          val limit = minOf(buffer.size, PROPS_READ_CAP - output.length)
          val read = reader.read(buffer, 0, limit)
          if (read <= 0) {
            break
          }
          output.append(buffer, 0, read)
        }
      }
      // A stuck getprop must not stall the preflight screen; the values read so
      // far are still useful, so only the timeout is ignored.
      proc.waitFor(PROPS_WAIT_MS, TimeUnit.MILLISECONDS)
      val map = HashMap<String, String>()
      for (line in output.lineSequence()) {
        val trimmed = line.trim()
        if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) {
          continue
        }
        val separator = trimmed.indexOf("]: [")
        if (separator <= 1) {
          continue
        }
        val key = trimmed.substring(1, separator)
        val value = trimmed.substring(separator + 4, trimmed.length - 1)
        if (key.isNotEmpty()) {
          map[key] = value
        }
      }
      map
    } catch (_: Throwable) {
      null
    } finally {
      try {
        proc.destroy()
      } catch (_: Throwable) {
        // Ignore: the process is already gone.
      }
    }
  }

  private fun nativeBridgeInfo(): Map<String, Any?> {
    val bridgeExec = sysprop("ro.enable.native.bridge.exec")
    return mapOf(
      "isa_arm" to capString(sysprop("ro.dalvik.vm.isa.arm")),
      "isa_arm64" to capString(sysprop("ro.dalvik.vm.isa.arm64")),
      "bridge" to capString(sysprop("ro.dalvik.vm.native.bridge")),
      // false would claim "checked and disabled", so keep null when the prop is absent.
      "enabled" to bridgeExec?.let { value -> value == "1" },
    )
  }

  private fun buildHits(): List<String> {
    val fields = listOf<String?>(
      Build.FINGERPRINT,
      Build.MODEL,
      Build.MANUFACTURER,
      Build.BRAND,
      Build.DEVICE,
      Build.PRODUCT,
      Build.HARDWARE,
      Build.BOARD,
      Build.HOST,
      Build.TAGS,
      Build.TYPE,
      Build.ID,
      Build.VERSION.RELEASE,
    )
    val haystack = fields.joinToString(" ") { field -> field ?: "" }.lowercase(Locale.US)
    return EMULATOR_BUILD_KEYWORDS.filter { keyword -> haystack.contains(keyword) }
  }

  /**
   * True when `Build.FINGERPRINT` follows the official
   * `brand/product/device:release/id/incremental:type/tags` layout and every part
   * matches the corresponding `Build.*` value. A truncated or crafted fingerprint
   * simply returns false; this check never throws.
   */
  private fun fingerprintCoherent(): Boolean {
    val match = FINGERPRINT_PATTERN.matchEntire(Build.FINGERPRINT) ?: return false
    val parts = match.groupValues
    return parts[1] == Build.BRAND &&
      parts[2] == Build.PRODUCT &&
      parts[3] == Build.DEVICE &&
      parts[4] == Build.VERSION.RELEASE &&
      parts[5] == Build.ID &&
      parts[6] == Build.VERSION.INCREMENTAL &&
      parts[7] == Build.TYPE &&
      parts[8] == Build.TAGS
  }

  private fun collectEmulatorArtifacts(result: MutableMap<String, Any?>) {
    result["qemu_files"] = try {
      QEMU_FILE_PATHS.filter { path -> pathExists(path) }
    } catch (_: Throwable) {
      emptyList()
    }
    result["genymotion_files"] = try {
      GENYMOTION_FILE_PATHS.filter { path -> pathExists(path) }
    } catch (_: Throwable) {
      emptyList()
    }
  }

  @Suppress("DEPRECATION")
  private fun collectTelephonySignals(result: MutableMap<String, Any?>, context: Context?) {
    val telephony = try {
      context?.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
    } catch (_: Throwable) {
      null
    }
    val phoneType = try {
      telephony?.phoneType
    } catch (_: Throwable) {
      null
    }
    result["phone_type"] = phoneType?.takeIf { value -> value in (-1..10) }
    val simState = try {
      telephony?.simState
    } catch (_: Throwable) {
      null
    }
    // SIM_STATE_PRESENT (11) exists on newer APIs but the shared schema caps this
    // at 10; an unmapped value is reported as unavailable instead of failing the
    // validation of the whole preflight payload.
    result["sim_state"] = simState?.takeIf { value -> value in (-1..10) }
    val operator = try {
      capString(telephony?.networkOperator)
    } catch (_: Throwable) {
      null
    }
    if (operator != null) {
      result["network_operator"] = operator
    }
    result["has_telephony"] = try {
      context?.packageManager?.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
    } catch (_: Throwable) {
      null
    }
  }

  private fun collectSensorSignals(result: MutableMap<String, Any?>, context: Context?) {
    if (context == null) {
      result["sensor_count"] = null
      result["has_accelerometer"] = null
      result["has_gyroscope"] = null
      result["feature_sensor_desync"] = null
      return
    }
    val manager = try {
      context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    } catch (_: Throwable) {
      null
    }
    if (manager == null) {
      result["sensor_count"] = null
      result["has_accelerometer"] = null
      result["has_gyroscope"] = null
      result["feature_sensor_desync"] = null
      return
    }
    result["sensor_count"] = try {
      manager.getSensorList(Sensor.TYPE_ALL).size
    } catch (_: Throwable) {
      null
    }
    result["has_accelerometer"] = try {
      manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) != null
    } catch (_: Throwable) {
      null
    }
    result["has_gyroscope"] = try {
      manager.getDefaultSensor(Sensor.TYPE_GYROSCOPE) != null
    } catch (_: Throwable) {
      null
    }
    result["feature_sensor_desync"] = try {
      var mismatches = 0
      for ((feature, sensorType) in FEATURE_SENSOR_PAIRS) {
        val sensorPresent = try {
          manager.getDefaultSensor(sensorType) != null
        } catch (_: Throwable) {
          null
        }
        if (sensorPresent == null) {
          continue
        }
        val featurePresent = try {
          context.packageManager.hasSystemFeature(feature)
        } catch (_: Throwable) {
          null
        }
        if (featurePresent == null) {
          continue
        }
        if (featurePresent != sensorPresent) {
          mismatches += 1
        }
      }
      mismatches
    } catch (_: Throwable) {
      null
    }
  }

  private fun collectPackageSignals(result: MutableMap<String, Any?>, manager: PackageManager?) {
    result["vm_packages"] = installedPackageNames(manager, VM_PACKAGES)
    result["cloner_packages"] = installedPackageNames(manager, CLONER_PACKAGES)
    result["root_packages"] = installedPackageNames(manager, ROOT_PACKAGES)
    result["hook_packages"] = installedPackageNames(manager, HOOK_PACKAGES)
  }

  /**
   * Direct lookups instead of `getInstalledPackages`: the app only holds explicit
   * `<queries>` visibility (no QUERY_ALL_PACKAGES), so enumeration would return
   * just our own package and look clean for the wrong reason.
   */
  @Suppress("DEPRECATION")
  private fun installedPackageNames(manager: PackageManager?, names: List<String>): List<String> {
    if (manager == null) {
      return emptyList()
    }
    val found = mutableListOf<String>()
    for (name in names) {
      try {
        manager.getPackageInfo(name, 0)
        found.add(name)
      } catch (_: PackageManager.NameNotFoundException) {
        // Not installed under this name.
      } catch (_: SecurityException) {
        // Android 11+ hides the package; treat as unknown, not installed.
      } catch (_: Throwable) {
        // A broken package manager must not abort the snapshot.
      }
    }
    return found
  }

  private fun collectSandboxSignals(result: MutableMap<String, Any?>, context: Context?) {
    if (context == null) {
      result["source_dir"] = null
      result["files_dir"] = null
      result["data_dir"] = null
      result["uid"] = null
      result["user_id"] = null
      result["source_dir_suspicious"] = null
      result["files_dir_suspicious"] = null
      return
    }
    try {
      val appInfo = context.applicationInfo
      val sourceDirRaw = try {
        appInfo.sourceDir
      } catch (_: Throwable) {
        null
      }
      val filesDirRaw = try {
        context.filesDir.absolutePath
      } catch (_: Throwable) {
        null
      }
      val dataDir = try {
        appInfo.dataDir
      } catch (_: Throwable) {
        null
      }
      val uid = Process.myUid()
      result["source_dir"] = capString(sourceDirRaw)
      result["files_dir"] = capString(filesDirRaw)
      result["data_dir"] = capString(dataDir)
      result["uid"] = uid
      // 0 = main user; > 0 = work profile, second user or a hosted clone.
      result["user_id"] = uid / 100000
      result["source_dir_suspicious"] = sourceDirRaw == null ||
        !sourceDirRaw.startsWith("/data/app/") ||
        sourceDirRaw.contains("/virtual/") ||
        sourceDirRaw.contains(".vapp")
      result["files_dir_suspicious"] = filesDirSuspicious(context.packageName, filesDirRaw)
    } catch (_: Throwable) {
      result["source_dir"] = null
      result["files_dir"] = null
      result["data_dir"] = null
      result["uid"] = null
      result["user_id"] = null
      result["source_dir_suspicious"] = null
      result["files_dir_suspicious"] = null
    }
  }

  /**
   * A legitimate APK lives under `/data/app/...` and its files under
   * `/data/data/<pkg>/files` or `/data/user/<n>/<pkg>/files`. Container engines
   * such as VirtualApp load the same APK from a host app's data directory.
   */
  private fun filesDirSuspicious(packageName: String, filesDirPath: String?): Boolean {
    if (filesDirPath == null) {
      return true
    }
    if (filesDirPath.contains("/virtual/")) {
      return true
    }
    val expectedPath = Regex("^/data/(data|user/\\d+)/${Regex.escape(packageName)}/files(/.*)?$")
    return !expectedPath.matches(filesDirPath)
  }

  private fun collectRootSignals(result: MutableMap<String, Any?>) {
    result["su_paths"] = try {
      SU_FILE_PATHS.filter { path -> pathExists(path) }
    } catch (_: Throwable) {
      emptyList()
    }
    result["test_keys"] = try {
      Build.TAGS?.contains("test-keys")
    } catch (_: Throwable) {
      null
    }
    result["rooted"] = try {
      isRooted()
    } catch (_: Throwable) {
      null
    }
  }

  private fun collectHookSignals(result: MutableMap<String, Any?>) {
    result["xposed_class"] = try {
      Class.forName(XPOSED_BRIDGE_CLASS)
      true
    } catch (_: Throwable) {
      false
    }
    val maps = try {
      readTextCapped("/proc/self/maps", MAPS_READ_CAP)
    } catch (_: Throwable) {
      null
    }
    // The schema does not allow a null list, so an unreadable maps file is
    // reported by omitting the key (absent = check did not run) rather than by
    // sending an empty list that looks clean.
    if (maps != null) {
      val haystack = maps.lowercase(Locale.US)
      result["hook_map_hits"] = HOOK_MAP_KEYWORDS.filter { keyword -> haystack.contains(keyword) }
    }
  }

  private fun collectSettingsSignals(result: MutableMap<String, Any?>, context: Context?) {
    if (context == null) {
      result["dev_options"] = null
      result["adb_enabled"] = null
      result["accessibility_services"] = emptyList<String>()
      return
    }
    result["dev_options"] = try {
      Settings.Global.getInt(
        context.contentResolver,
        Settings.Global.DEVELOPMENT_SETTINGS_ENABLED,
        0,
      ) == 1
    } catch (_: Throwable) {
      null
    }
    result["adb_enabled"] = try {
      Settings.Global.getInt(context.contentResolver, Settings.Global.ADB_ENABLED, 0) == 1
    } catch (_: Throwable) {
      null
    }
    result["accessibility_services"] = try {
      val raw = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
      )
      raw
        ?.split(":")
        ?.mapNotNull { entry -> capString(entry) }
        ?.take(ACCESSIBILITY_MAX_ENTRIES)
        ?: emptyList()
    } catch (_: Throwable) {
      emptyList()
    }
  }

  /** Battery level/status/charging from the sticky battery broadcast; null on refusal. */
  private fun batterySnapshot(context: Context?): Map<String, Any?>? {
    if (context == null) {
      return null
    }
    return try {
      val manager = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
      val level = try {
        manager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
      } catch (_: Throwable) {
        -1
      }
      val sticky = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val status = sticky?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
      mapOf(
        "level" to level,
        "status" to status,
        "charging" to (
          status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL
          ),
      )
    } catch (_: Throwable) {
      null
    }
  }

  /**
   * GPU vendor/renderer/version through a hidden 1x1 EGL pbuffer, like the
   * blueprint. Emulator stacks usually report SwiftShader or a software GL
   * implementation; this is a low-weight consistency signal only.
   */
  private fun glStrings(): Map<String, Any?>? {
    return try {
      val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
      if (display == null || display === EGL14.EGL_NO_DISPLAY) {
        null
      } else {
        val version = IntArray(2)
        if (!EGL14.eglInitialize(display, version, 0, version, 1)) {
          null
        } else {
          val configs = arrayOfNulls<EGLConfig>(1)
          val configCount = IntArray(1)
          val configChosen = EGL14.eglChooseConfig(
            display,
            intArrayOf(
              EGL14.EGL_SURFACE_TYPE,
              EGL14.EGL_PBUFFER_BIT,
              EGL14.EGL_RENDERABLE_TYPE,
              EGL14.EGL_OPENGL_ES2_BIT,
              EGL14.EGL_NONE,
            ),
            0,
            configs,
            0,
            1,
            configCount,
            0,
          )
          val config = configs[0]
          if (!configChosen || configCount[0] == 0 || config == null) {
            null
          } else {
            val surface = EGL14.eglCreatePbufferSurface(
              display,
              config,
              intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE),
              0,
            )
            val glContext = EGL14.eglCreateContext(
              display,
              config,
              EGL14.EGL_NO_CONTEXT,
              intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE),
              0,
            )
            try {
              if (!EGL14.eglMakeCurrent(display, surface, surface, glContext)) {
                null
              } else {
                mapOf(
                  "vendor" to capString(GLES20.glGetString(GLES20.GL_VENDOR)),
                  "renderer" to capString(GLES20.glGetString(GLES20.GL_RENDERER)),
                  "version" to capString(GLES20.glGetString(GLES20.GL_VERSION)),
                )
              }
            } finally {
              EGL14.eglMakeCurrent(
                display,
                EGL14.EGL_NO_SURFACE,
                EGL14.EGL_NO_SURFACE,
                EGL14.EGL_NO_CONTEXT,
              )
              EGL14.eglDestroySurface(display, surface)
              EGL14.eglDestroyContext(display, glContext)
              EGL14.eglReleaseThread()
            }
          }
        }
      }
    } catch (_: Throwable) {
      null
    }
  }

  /**
   * Samples `TYPE_ACCELEROMETER` at `SENSOR_DELAY_GAME` until [target] events
   * arrive or [timeoutMs] elapses.
   *
   * Welford's algorithm keeps one sample counter per event and applies it to all
   * three axes. The blueprint draft incremented the count once per axis, which
   * divides the variance by three. Real MEMS accelerometers never report an
   * identical vector twice at rest; synthetic VM/emulator vectors do, which is
   * what the server scores.
   *
   * @return null when there is no accelerometer or registration fails.
   */
  private fun probeAccelerometer(target: Int, timeoutMs: Int): Map<String, Any?>? {
    val sampleTarget = target.coerceIn(ACCEL_MIN_SAMPLES, ACCEL_MAX_SAMPLES)
    val sampleTimeout = timeoutMs.toLong().coerceIn(ACCEL_MIN_TIMEOUT_MS, ACCEL_MAX_TIMEOUT_MS)
    val context = applicationContext() ?: return null
    val manager = try {
      context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    } catch (_: Throwable) {
      null
    }
    val sensor = try {
      manager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    } catch (_: Throwable) {
      null
    }
    if (manager == null || sensor == null) {
      return null
    }

    val latch = CountDownLatch(1)
    val mean = DoubleArray(3)
    val m2 = DoubleArray(3)
    var samples = 0
    val distinct = HashSet<Triple<Float, Float, Float>>()
    val mainHandler = Handler(Looper.getMainLooper())

    val listener = object : SensorEventListener {
      override fun onSensorChanged(event: SensorEvent) {
        if (latch.count == 0L || event.values.size < 3) {
          return
        }
        samples += 1
        for (axis in 0..2) {
          val value = event.values[axis].toDouble()
          val delta = value - mean[axis]
          mean[axis] += delta / samples
          m2[axis] += delta * (value - mean[axis])
        }
        distinct.add(Triple(event.values[0], event.values[1], event.values[2]))
        if (samples >= sampleTarget) {
          latch.countDown()
        }
      }

      override fun onAccuracyChanged(changedSensor: Sensor?, accuracy: Int) {
        // Accuracy changes carry no useful signal for a variance probe.
      }
    }

    val registered = try {
      manager.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_GAME, mainHandler)
    } catch (_: Throwable) {
      false
    }
    if (!registered) {
      return null
    }

    mainHandler.postDelayed({ latch.countDown() }, sampleTimeout)
    try {
      latch.await(sampleTimeout + ACCEL_EXTRA_WAIT_MS, TimeUnit.MILLISECONDS)
    } catch (_: InterruptedException) {
      Thread.currentThread().interrupt()
    } finally {
      try {
        manager.unregisterListener(listener)
      } catch (_: Throwable) {
        // The sensor service may already be gone.
      }
    }

    val variance = DoubleArray(3) { axis ->
      if (samples > 1) m2[axis] / (samples - 1) else 0.0
    }
    return mapOf(
      "samples" to samples,
      "distinct" to distinct.size,
      "variance_x" to variance[0],
      "variance_y" to variance[1],
      "variance_z" to variance[2],
    )
  }

  /** Trims and caps a reported string to the shared schema's 160 character limit. */
  private fun capString(value: String?): String? {
    return value?.trim()?.takeIf { it.isNotEmpty() }?.take(SIGNAL_STRING_MAX_CHARS)
  }

  private fun pathExists(path: String): Boolean {
    return try {
      File(path).exists()
    } catch (_: Throwable) {
      false
    }
  }

  /** Reads at most [maxChars] characters of a file; null when it cannot be read. */
  private fun readTextCapped(path: String, maxChars: Int): String? {
    return try {
      File(path).bufferedReader().use { reader ->
        val limit = maxChars.coerceAtLeast(1)
        val buffer = CharArray(limit)
        var total = 0
        while (total < limit) {
          val read = reader.read(buffer, total, limit - total)
          if (read <= 0) {
            break
          }
          total += read
        }
        if (total <= 0) null else String(buffer, 0, total)
      }
    } catch (_: Throwable) {
      null
    }
  }

  /**
   * Reads a `ro.*` system property through reflection. Hidden-API filtering may
   * deny this on some releases, in which case null means "unavailable".
   */
  private fun sysprop(key: String): String? {
    return try {
      val systemProperties = Class.forName("android.os.SystemProperties")
      val getter = systemProperties.getMethod("get", String::class.java)
      (getter.invoke(null, key) as? String)?.takeIf { it.isNotEmpty() }
    } catch (_: Throwable) {
      null
    }
  }
}
