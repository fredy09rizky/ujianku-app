import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AdminProfile, LoginAdminData } from "@ujianku/shared";
import { ADMIN_IDLE_MINUTES } from "@ujianku/shared";
import { api, describeError, getSessionToken, RequestError, setSessionToken } from "./api";

interface AuthValue {
  admin: AdminProfile | null;
  loading: boolean;
  message: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: (reason?: string) => Promise<void>;
  clearMessage: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getSessionToken()));
  const [message, setMessage] = useState<string | null>(null);
  const idleTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!getSessionToken()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    api<AdminProfile>("/admin/me")
      .then((profile) => {
        if (!cancelled) {
          setAdmin(profile);
        }
      })
      .catch((caught: unknown) => {
        if (cancelled) {
          return;
        }
        // Only a real authentication failure may destroy the local session.
        // A network failure (status 0) must keep the token so the guru can
        // simply reload once the server is reachable again.
        const authFailed =
          caught instanceof RequestError &&
          (caught.status === 401 ||
            caught.code === "SESI_KEDALUARSA" ||
            caught.code === "SESI_DIPAKAI_PERANGKAT_LAIN");
        if (authFailed) {
          setSessionToken(null);
          setAdmin(null);
          // Same explanation as the auth-lost event: a silent bounce to the
          // login page looks like a bug to the teacher.
          setMessage(
            caught instanceof RequestError && caught.code === "SESI_DIPAKAI_PERANGKAT_LAIN"
              ? "Akunmu dipakai di perangkat lain. Silakan masuk kembali."
              : "Sesi kamu sudah berakhir. Silakan masuk kembali.",
          );
          return;
        }
        setAdmin(null);
        setMessage(
          caught instanceof RequestError && caught.status === 0
            ? "Server tidak terjangkau. Sesimu masih tersimpan; periksa koneksi lalu muat ulang halaman."
            : describeError(caught),
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onAuthLost = (event: Event): void => {
      const detail = (event as CustomEvent<{ code?: string }>).detail;
      setSessionToken(null);
      setAdmin(null);
      setMessage(
        detail?.code === "SESI_DIPAKAI_PERANGKAT_LAIN"
          ? "Akunmu dipakai di perangkat lain. Silakan masuk kembali."
          : "Sesi kamu sudah berakhir. Silakan masuk kembali.",
      );
    };
    window.addEventListener("admin:auth-lost", onAuthLost);
    return () => window.removeEventListener("admin:auth-lost", onAuthLost);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const data = await api<LoginAdminData>("/admin/login", {
      method: "POST",
      auth: false,
      body: { username, password },
    });
    setSessionToken(data.session_token);
    setAdmin(data.admin);
    setMessage(null);
    setLoading(false);
  }, []);

  const logout = useCallback(async (reason?: string) => {
    try {
      await api("/admin/logout", { method: "POST" });
    } catch {
      // Session may already be invalid.
    }
    setSessionToken(null);
    setAdmin(null);
    setMessage(reason ?? null);
  }, []);

  useEffect(() => {
    if (!admin) {
      return;
    }
    const arm = (): void => {
      if (idleTimer.current !== null) {
        window.clearTimeout(idleTimer.current);
      }
      idleTimer.current = window.setTimeout(() => {
        void logout(
          `Kamu keluar otomatis karena tidak ada aktivitas selama ${ADMIN_IDLE_MINUTES} menit.`,
        );
      }, ADMIN_IDLE_MINUTES * 60 * 1000);
    };
    arm();
    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "touchstart", "scroll"];
    for (const event of events) {
      window.addEventListener(event, arm, { passive: true });
    }
    return () => {
      if (idleTimer.current !== null) {
        window.clearTimeout(idleTimer.current);
        idleTimer.current = null;
      }
      for (const event of events) {
        window.removeEventListener(event, arm);
      }
    };
  }, [admin, logout]);

  const clearMessage = useCallback(() => setMessage(null), []);

  return (
    <AuthContext.Provider value={{ admin, loading, message, login, logout, clearMessage }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth harus dipakai di dalam AuthProvider");
  }
  return value;
}
