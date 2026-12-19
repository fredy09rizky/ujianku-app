import type { AdminRole, SiswaStatus } from "@ujianku/shared";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  MASTER_KEY: string;
  TOKEN_PEPPER: string;
  SESSION_SECRET: string;
  SERVER_SIGN_PRIV: string;
  SERVER_SIGN_PUB: string;
  ENVIRONMENT: string;
  /**
   * Minimum accepted `X-App-Build` for `/app/*` (set in wrangler.jsonc, so
   * raising the client gate is a config change, not a code deploy).
   */
  MIN_APP_BUILD?: string;
  /** Local smoke tests only; never set on the production Worker. */
  KEY_ATTESTATION_TEST_TOKEN?: string;
}

export interface AdminContext {
  id: number;
  username: string;
  nama_display: string;
  role: AdminRole;
  sid: string;
  /**
   * Classes a guru is assigned to. Empty for the owner, which means "all
   * classes" (the owner is not scoped).
   */
  kelas_ids: number[];
}

export interface SiswaContext {
  id: number;
  username: string;
  nama_display: string;
  kelas_id: number;
  status: SiswaStatus;
  sid: string;
  last_device_fp: string | null;
}

export interface Variables {
  serverTime: string;
  admin: AdminContext;
  siswa: SiswaContext;
}

export type AppEnv = {
  Bindings: Env;
  Variables: Variables;
};
