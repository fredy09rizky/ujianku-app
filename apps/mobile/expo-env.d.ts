/// <reference types="expo/types" />

declare namespace NodeJS {
  interface ProcessEnv {
    EXPO_PUBLIC_API_URL?: string;
    EXPO_PUBLIC_SERVER_SIGN_PUB?: string;
    /**
     * Consumed only by plugins/with-apk-signature-hash.js at build time. It is
     * never read by app code, so it does not ship inside the JS bundle (#73).
     */
    EXPO_PUBLIC_APK_SIGNATURE_SHA256?: string;
    /** Set to "1" for local development so the network config allows localhost. */
    EXPO_PUBLIC_DEV_API?: string;
    EAS_PROJECT_ID?: string;
  }
}
