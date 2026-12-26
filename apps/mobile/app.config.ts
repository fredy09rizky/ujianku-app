import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Single source of the APK build number: Android versionCode, the JS
 * `extra.appBuild`, and therefore the `X-App-Build` header all agree. Raising
 * it also requires raising `MIN_APP_BUILD` in worker/wrangler.jsonc AFTER the
 * new APK is distributed (predeploy-check refuses the reverse order).
 * Current value is the APK being built: v21 carries D1 (ada_sesi copy), D2
 * (SESI_UJIAN_TIDAK_DITEMUKAN handling) and D4 (Expo/tooling updates). v20 is
 * FINISHED but not yet verified on a physical phone; the latest distributed APK
 * is still v19, so MIN_APP_BUILD in worker/wrangler.jsonc stays 19 until a
 * verified APK is actually distributed. An APK must be distributed before
 * MIN_APP_BUILD may move to the same number.
 */
const APP_BUILD_CODE = 21;

export default ({ config }: ConfigContext): ExpoConfig => {
  const serverSignPub = process.env.EXPO_PUBLIC_SERVER_SIGN_PUB ?? "";
  // A release build without the public verify key makes every student fail the
  // preflight "Konfigurasi keamanan aplikasi" check. Fail the EAS build instead
  // of burning a build slot on an unusable APK (like the signature-hash plugin).
  if (process.env.EAS_BUILD && !serverSignPub) {
    throw new Error(
      "EXPO_PUBLIC_SERVER_SIGN_PUB wajib diisi untuk build EAS. Tanpa kunci ini APK tidak bisa dipakai siswa.",
    );
  }
  return {
    ...config,
    name: "UjianKu",
    slug: "ujianku",
    version: "1.0.0",
    scheme: "ujianku",
    platforms: ["android"],
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,
    splash: {
      image: "./assets/splash.png",
      resizeMode: "contain",
      backgroundColor: "#FFFFFF",
    },
    android: {
      package: "id.smk.ujianku",
      versionCode: APP_BUILD_CODE,
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#2563EB",
      },
      softwareKeyboardLayoutMode: "resize",
      permissions: [
        // Needed for the screenshot listener on Android 13 and below.
        // (Android 14+ uses DETECT_SCREEN_CAPTURE, added by expo-screen-capture.)
        "android.permission.READ_MEDIA_IMAGES",
        // Declares that the app may ask for Do Not Disturb access (APK v9 opsi A).
        // The student still has to grant it manually in system settings.
        "android.permission.ACCESS_NOTIFICATION_POLICY",
      ],
      // Permissions added by the Expo template/config plugins that this app
      // never needs. WRITE_SETTINGS comes from expo-brightness even though the
      // app only changes window-level brightness.
      blockedPermissions: [
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.WRITE_SETTINGS",
        "android.permission.WRITE_EXTERNAL_STORAGE",
      ],
    },
    plugins: [
      "expo-router",
      "expo-secure-store",
      // QR token scanning. Camera only; microphone/audio recording is not needed.
      [
        "expo-camera",
        {
          cameraPermission: "UjianKu memakai kamera hanya untuk memindai QR token ujian.",
          recordAudioAndroid: false,
          barcodeScannerEnabled: true,
        },
      ],
      [
        "expo-build-properties",
        {
          android: {
            minSdkVersion: 24,
            // Expo SDK 58 AARs (expo.modules.* 58.0.x) declare minCompileSdk 37.
            // compileSdk may be raised independently of targetSdk; target stays 36
            // so runtime behavior matches what was tested on Android 10+ devices.
            compileSdkVersion: 37,
            targetSdkVersion: 36,
            enableProguardInReleaseBuilds: true,
            // Resource shrinking stripped `string/ujianku_expected_apk_signature_sha256`
            // (only referenced dynamically via getIdentifier) even with a
            // res/raw/keep.xml rule, so every release APK failed its own signature
            // check on devices (bug 3 Dec 2026). Keep resources intact; the APK is
            // dominated by native libraries anyway (DECISIONS 2026-12-03).
            enableShrinkResourcesInReleaseBuilds: false,
            usesCleartextTraffic: false,
            // Students' phones are ARM only. Building the two emulator ABIs
            // (x86, x86_64) adds roughly 17 MB per APK for nobody.
            buildArchs: ["arm64-v8a", "armeabi-v7a"],
          },
        },
      ],
      "./plugins/with-network-security",
      "./plugins/with-apk-signature-hash",
      // Declares the <queries> package list used by the v11 integrity collector
      // and the REQUIRE_SECURE_ENV opt-out for app-virtualization containers.
      "./plugins/android-queries",
    ],
    extra: {
      // Fallback points at the real production Worker; a wrong default would make
      // a misconfigured build silently talk to a non-existent API.
      apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "https://ujianku.fredy09rizky.workers.dev",
      serverSignPub,
      // Read by src/config.ts so X-App-Build is available in APK, Expo Go and
      // dev without depending on how the embedded config exposes versionCode.
      appBuild: String(APP_BUILD_CODE),
      // EXPO_PUBLIC_APK_SIGNATURE_SHA256 is intentionally NOT copied into `extra`:
      // it is injected into native resources by ./plugins/with-apk-signature-hash
      // so it never ships in the JS bundle (audit #73).
      eas: {
        projectId: process.env.EAS_PROJECT_ID ?? "3a62b468-f189-4ff4-8094-a896db58ba02",
      },
    },
  };
};
