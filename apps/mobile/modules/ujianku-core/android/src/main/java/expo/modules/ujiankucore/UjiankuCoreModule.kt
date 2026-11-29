package expo.modules.ujiankucore

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.view.WindowManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest

/** Result strings returned by [UjiankuCoreModule.startExamKiosk]. */
private const val KIOSK_PINNED = "PINNED"
private const val KIOSK_ALREADY_PINNED = "ALREADY_PINNED"
private const val KIOSK_NOT_SUPPORTED = "NOT_SUPPORTED"
private const val KIOSK_NO_ACTIVITY = "NO_ACTIVITY"

class UjiankuCoreModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("UjiankuCore")

    // Emitted when the user tries to leave the exam activity (home / recents / gesture).
    // The JS layer turns this into an EXIT_FORCED audit event.
    Events("onUserLeavesActivity", "onActivityEntersBackground")

    OnUserLeavesActivity {
      sendEvent("onUserLeavesActivity")
    }

    OnActivityEntersBackground {
      sendEvent("onActivityEntersBackground")
    }

    Function("isEmulator") {
      isEmulator()
    }

    Function("isRooted") {
      isRooted()
    }

    Function("hasUserCa") {
      hasUserCa()
    }

    Function("isInMultiWindowMode") {
      val activity = appContext.currentActivity ?: return@Function false
      activity.isInMultiWindowMode
    }

    Function("apkSignatureValid") { expectedSha256: String ->
      apkSignatureValid(expectedSha256)
    }

    Function("getDeviceFingerprint") {
      deviceFingerprint()
    }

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

    /** Best-effort attempt to bring our own task back to the foreground. */
    Function("bringAppToFront") {
      bringAppToFront()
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
    val path = System.getenv("PATH") ?: return false
    for (entry in path.split(":")) {
      if (entry.isNotBlank() && File(entry, "su").exists()) {
        return true
      }
    }
    return false
  }

  private fun hasUserCa(): Boolean {
    return try {
      val keyStore = KeyStore.getInstance("AndroidCAStore")
      keyStore.load(null, null)
      val aliases = keyStore.aliases()
      while (aliases.hasMoreElements()) {
        val alias = aliases.nextElement()
        if (alias.startsWith("user:")) {
          return true
        }
      }
      false
    } catch (_: Throwable) {
      false
    }
  }

  private fun normalizedHash(value: String): String {
    return value.replace(":", "").replace(" ", "").lowercase()
  }

  private fun apkSignatureValid(expectedSha256: String): Boolean {
    val context = applicationContext() ?: return false
    val debuggable = (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
    if (debuggable) {
      // Development builds are self-signed by Expo/EAS and can never match the
      // release certificate hash, so signature verification is skipped there
      // (see DECISIONS.md). Release builds always verify for real.
      return true
    }
    val expected = normalizedHash(expectedSha256)
    if (expected.isEmpty()) {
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

  private fun openInternetPanel() {
    val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)
    } else {
      Intent(Settings.ACTION_WIRELESS_SETTINGS)
    }
    val current = activity()
    if (current != null) {
      current.startActivity(intent)
      return
    }
    val context = applicationContext() ?: return
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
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
      current.startLockTask()
      if (isKioskActive()) KIOSK_PINNED else KIOSK_NOT_SUPPORTED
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

  private fun bringAppToFront(): Boolean {
    val current = activity()
    if (current != null) {
      return try {
        val intent = Intent(current, current.javaClass)
        intent.addFlags(
          Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP
        )
        current.startActivity(intent)
        true
      } catch (_: Throwable) {
        false
      }
    }
    val context = applicationContext() ?: return false
    return try {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return false
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
      context.startActivity(launch)
      true
    } catch (_: Throwable) {
      // Android 10+ blocks background activity starts; the caller must show the
      // "return to the app" overlay instead.
      false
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
