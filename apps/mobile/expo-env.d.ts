/// <reference types="expo/types" />

declare namespace NodeJS {
  interface ProcessEnv {
    EXPO_PUBLIC_API_URL?: string;
    EXPO_PUBLIC_SERVER_SIGN_PUB?: string;
    EXPO_PUBLIC_APK_SIGNATURE_SHA256?: string;
    EAS_PROJECT_ID?: string;
  }
}
