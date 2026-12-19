import Constants from "expo-constants";

interface ExtraShape {
  apiUrl?: unknown;
  serverSignPub?: unknown;
  appBuild?: unknown;
}

const extra = (Constants.expoConfig?.extra ?? {}) as ExtraShape;

function readString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

const PRODUCTION_API_URL = "https://ujianku.fredy09rizky.workers.dev";

export const API_URL = readString(extra.apiUrl, PRODUCTION_API_URL).replace(/\/+$/, "");
export const SERVER_SIGN_PUB = readString(extra.serverSignPub, "");
export const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";
const buildCode = Constants.expoConfig?.android?.versionCode;
export const APP_BUILD =
  readString(extra.appBuild, "") ||
  (typeof buildCode === "number" ? String(buildCode) : "");

// The expected APK signature hash is deliberately NOT exposed here. It is baked
// into native Android resources at build time by plugins/with-apk-signature-hash.js
// and read by the Kotlin module, so patching this JS bundle cannot bypass the
// signature check (audit #73).
