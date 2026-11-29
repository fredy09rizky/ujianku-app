package expo.modules.ujiankucore

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest

class UjiankuCoreModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("UjiankuCore")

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

    Function("requestScreenPinning") {
      requestScreenPinning()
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
    if (fingerprint.startsWith("generic") || fingerprint.contains("emulator") || fingerprint.contains("unknown")) {
      return true
    }
    if (model.contains("google_sdk") || model.contains("emulator") || model.contains("android sdk built for")) {
      return true
    }
    if (product.contains("sdk") || product.contains("emulator") || product.contains("simulator") || product.contains("vbox") || product.contains("goldfish") || product.contains("ranchu")) {
      return true
    }
    if (hardware.contains("goldfish") || hardware.contains("ranchu") || hardware.contains("vbox") || hardware.contains("x86")) {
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
      Build.FINGERPRINT,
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

  private fun requestScreenPinning() {
    val current = activity() ?: return
    try {
      current.startLockTask()
    } catch (_: Throwable) {
      // Screen pinning is optional and depends on the device policy.
    }
  }
}
