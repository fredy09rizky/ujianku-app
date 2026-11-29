import Constants from "expo-constants";

interface ExtraShape {
  apiUrl?: unknown;
  serverSignPub?: unknown;
  apkSignatureSha256?: unknown;
}

const extra = (Constants.expoConfig?.extra ?? {}) as ExtraShape;

function readString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

const PRODUCTION_API_URL = "https://ujianku.fredy09rizky.workers.dev";

export const API_URL = readString(extra.apiUrl, PRODUCTION_API_URL).replace(/\/+$/, "");
export const SERVER_SIGN_PUB = readString(extra.serverSignPub, "");
export const APK_SIGNATURE_SHA256 = readString(extra.apkSignatureSha256, "");
export const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";
