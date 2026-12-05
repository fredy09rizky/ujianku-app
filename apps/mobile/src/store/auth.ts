import { create } from "zustand";
import type {
  LoginSiswaData,
  ProfileData,
  SesiAktifInfo,
  SiswaProfile,
  UjianSiswa,
} from "@ujianku/shared";
import { ApiError } from "@ujianku/shared";
import * as SecureStore from "expo-secure-store";
import { apiRequest } from "../api/client";
import { getDeviceFingerprint } from "../lib/device";
import { useExamStore } from "./exam";

const TOKEN_KEY = "ujianku.session.token";
const CACHE_KEY = "ujianku.session.cache";

interface CachedProfile {
  siswa: SiswaProfile;
  ujian: UjianSiswa[];
  sesi_aktif: SesiAktifInfo | null;
}

interface AuthState {
  token: string | null;
  siswa: SiswaProfile | null;
  ujian: UjianSiswa[];
  sesiAktif: SesiAktifInfo | null;
  initialized: boolean;
  message: string | null;
  login: (username: string, password: string) => Promise<void>;
  restore: () => Promise<void>;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  clearMessage: () => void;
  handleSessionLost: (code: string) => void;
}

async function saveCache(data: CachedProfile): Promise<void> {
  try {
    await SecureStore.setItemAsync(CACHE_KEY, JSON.stringify(data));
  } catch {
    // Cache is optional; auth still works from the token.
  }
}

async function clearStorage(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(CACHE_KEY);
  } catch {
    // Ignore storage errors on logout.
  }
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  token: null,
  siswa: null,
  ujian: [],
  sesiAktif: null,
  initialized: false,
  message: null,

  login: async (username, password) => {
    const deviceFp = await getDeviceFingerprint();
    const data = await apiRequest<LoginSiswaData>("/app/login", {
      method: "POST",
      body: { username, password, device_fp: deviceFp },
    });
    await SecureStore.setItemAsync(TOKEN_KEY, data.session_token);
    // A new login must never inherit the previous student's in-memory exam/link
    // or pending event queue (shared-phone scenario).
    useExamStore.getState().clear();
    await saveCache({ siswa: data.siswa, ujian: data.ujian, sesi_aktif: data.sesi_aktif });
    set({
      token: data.session_token,
      siswa: data.siswa,
      ujian: data.ujian,
      sesiAktif: data.sesi_aktif,
      initialized: true,
      message: null,
    });
  },

  restore: async () => {
    if (get().initialized) {
      return;
    }
    let token: string | null = null;
    try {
      token = await SecureStore.getItemAsync(TOKEN_KEY);
    } catch {
      token = null;
    }
    if (!token) {
      set({ initialized: true });
      return;
    }
    let cached: CachedProfile | null = null;
    try {
      const raw = await SecureStore.getItemAsync(CACHE_KEY);
      if (raw) {
        cached = JSON.parse(raw) as CachedProfile;
      }
    } catch {
      cached = null;
    }
    if (cached) {
      set({
        token,
        siswa: cached.siswa,
        ujian: cached.ujian,
        sesiAktif: cached.sesi_aktif,
      });
    } else {
      set({ token });
    }
    try {
      await get().refresh();
    } catch {
      // Keep cached session when the network is unavailable.
    } finally {
      set({ initialized: true });
    }
  },

  refresh: async () => {
    const token = get().token;
    if (!token) {
      return;
    }
    try {
      const profile = await apiRequest<ProfileData>("/app/profile", { token });
      const cache: CachedProfile = {
        siswa: profile.siswa,
        ujian: profile.ujian,
        sesi_aktif: profile.sesi_aktif,
      };
      await saveCache(cache);
      set({
        siswa: profile.siswa,
        ujian: profile.ujian,
        sesiAktif: profile.sesi_aktif,
      });
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === "SESI_KEDALUARSA" || error.code === "SESI_DIPAKAI_PERANGKAT_LAIN")
      ) {
        get().handleSessionLost(error.code);
        return;
      }
      throw error;
    }
  },

  logout: async () => {
    useExamStore.getState().clear();
    await clearStorage();
    set({
      token: null,
      siswa: null,
      ujian: [],
      sesiAktif: null,
      initialized: true,
      message: null,
    });
  },

  clearMessage: () => set({ message: null }),

  handleSessionLost: (code) => {
    useExamStore.getState().clear();
    void clearStorage();
    set({
      token: null,
      siswa: null,
      ujian: [],
      sesiAktif: null,
      initialized: true,
      message:
        code === "SESI_DIPAKAI_PERANGKAT_LAIN"
          ? "Akunmu dipakai di perangkat lain. Silakan masuk kembali."
          : "Sesi kamu sudah berakhir. Silakan masuk kembali.",
    });
  },
}));
