import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => ({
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
  assetBundlePatterns: ["**/*"],
  splash: {
    image: "./assets/splash.png",
    resizeMode: "contain",
    backgroundColor: "#FFFFFF",
  },
  ios: {
    supportsTablet: false,
    bundleIdentifier: "id.smk.ujianku",
  },
  android: {
    package: "id.smk.ujianku",
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#2563EB",
    },
    softwareKeyboardLayoutMode: "resize",
    permissions: [
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.WRITE_SETTINGS",
    ],
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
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
          enableShrinkResourcesInReleaseBuilds: true,
          usesCleartextTraffic: false,
        },
      },
    ],
    "./plugins/with-network-security",
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "https://ujianku.workers.dev",
    serverSignPub: process.env.EXPO_PUBLIC_SERVER_SIGN_PUB ?? "",
    apkSignatureSha256: process.env.EXPO_PUBLIC_APK_SIGNATURE_SHA256 ?? "",
    eas: {
      projectId: process.env.EAS_PROJECT_ID ?? "4c86688b-a1ec-46cf-8b0f-e77cce0c4fa7",
    },
  },
});
