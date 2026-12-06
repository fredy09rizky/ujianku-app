package expo.modules.ujiankucore

import android.app.Activity
import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.KeyEvent
import android.view.Window
import android.view.WindowManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest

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
    Events("onUserLeavesActivity", "onActivityEntersBackground", "onWindowState")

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
      sendEvent("onActivityEntersBackground")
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

    Function("isVolumeKeysBlocked") {
      volumeKeysBlocked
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
  }

  private fun applicationContext(): Context? {
    return appContext.reactContext ?: appContext.currentActivity?.applicationContext
  }

  private fun activity(): Activity? {
    return appContext.currentActivity
  }

  private fun isEmulator(): Boolean {
    val fingerprint = Build.FINGERPRINT.lowercase()
    val model = Build.MODEL.lowercase()
    val product = Build.PRODUCT.lowercase()
    val hardware = Build.HARDWARE.lowercase()
    val brand = Build.BRAND.lowercase()
    val device = Build.DEVICE.lowercase()
    val manufacturer = Build.MANUFACTURER.lowercase()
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
    return false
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
      // (see DECISIONS.md). Release builds always verify for real.
      return true
    }
    val expected = expectedSignatureHash()
    if (expected.isEmpty()) {
      // Fail closed: a release APK built without the hash is not trustworthy.
      return false
    }
    return try {
      val packageName = context.packageName
      val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val info = context.packageManager.getPackageInfo(
          packageName,
          PackageManager.GET_SIGNING_CERTIFICATES
        )
        info.signingInfo?.apkContentsSigners?.map { it.toByteArray() } ?: emptyList()
      } else {
        @Suppress("DEPRECATION")
        val info = context.packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES)
        @Suppress("DEPRECATION")
        info.signatures?.map { it.toByteArray() } ?: emptyList()
      }
      signatures.any { signature ->
        val digest = MessageDigest.getInstance("SHA-256").digest(signature)
        val hex = digest.joinToString("") { byte -> "%02x".format(byte) }
        hex == expected
      }
    } catch (_: Throwable) {
      false
    }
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
}
