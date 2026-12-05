import { getUjiankuCore } from "../../modules/ujianku-core";
import { registerWindowGuardNative } from "./windowGuard";

export {
  getUjiankuCore,
  type KioskStartResult,
  type UjiankuCoreNative,
  type WindowStatePayload,
} from "../../modules/ujianku-core";

// `windowGuard.ts` stays free of React Native imports so its classifier can be
// unit tested under Node; the native module is injected once here (null in Expo
// Go / when the APK does not ship the module).
registerWindowGuardNative(getUjiankuCore());
