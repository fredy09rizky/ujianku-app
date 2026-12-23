import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as Battery from "expo-battery";
import NetInfo from "@react-native-community/netinfo";
import * as Device from "expo-device";
import { ApiError, BLOCK_BATTERY_BELOW, MIN_BATTERY_DEFAULT, POPUP_COPY } from "@ujianku/shared";
import type { ClaimData, PreflightBlockReason, PreflightData } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { SERVER_SIGN_PUB } from "../src/config";
import { getDeviceFingerprint, runIntegrityProbe, runNativePreflight } from "../src/lib/device";
import { newClaimKeypair, openClaimEnvelope } from "../src/lib/envelope";
import { getAttestationProof } from "../src/lib/integrity";
import { classifyWindow } from "../src/lib/windowGuard";
import { serverOffsetSeconds } from "../src/lib/serverTime";
import { getDndState, openDndAccessSettings, type DndState } from "../src/lib/examGuard";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Banner } from "../src/components/Banner";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { ChecklistRow, type CheckStatus } from "../src/components/Checklist";
import { Screen } from "../src/components/Screen";
import { ScreenHeader } from "../src/components/ScreenHeader";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

interface CheckItem {
  key: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

const BLOCK_MESSAGES: Record<PreflightBlockReason, string> = {
  EMULATOR: POPUP_COPY.preflight.emulator,
  ROOT: POPUP_COPY.preflight.root,
  CA_USER: POPUP_COPY.preflight.ca,
  SIGNATURE: POPUP_COPY.preflight.signature,
  MULTI_WINDOW: POPUP_COPY.preflight.multiWindow,
  BATTERY: POPUP_COPY.preflight.battery,
  MODULE: POPUP_COPY.preflight.module,
};

type NativePreflightResult = ReturnType<typeof runNativePreflight>;

/**
 * Classifies the CURRENT window from a fresh native probe. This screen is in
 * the foreground whenever the student taps a button, so `resumed`/`appActive`
 * are true and only the OS-reported window facts decide.
 */
function currentWindowState(native: NativePreflightResult): "SAFE" | "SPLIT" | "FLOATING" {
  if (!native.available) {
    return "SAFE";
  }
  return classifyWindow(
    {
      multiWindow: native.multiWindow,
      pip: native.pip,
      focused: native.windowFocused,
      resumed: true,
      // The preflight screen is not the exam screen: a call is not relevant here,
      // so it must not turn a claim into a false "floating app" block.
      inCall: false,
      lastCallAt: 0,
    },
    { appActive: true, exempt: false },
  );
}

/** Why the window is not safe, in the student's language. */
function unsafeWindowMessage(state: "SAFE" | "SPLIT" | "FLOATING"): string {
  return state === "SPLIT"
    ? POPUP_COPY.windowGuard.split
    : POPUP_COPY.windowGuard.floating;
}

export default function PreflightPage() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const pendingToken = useExamStore((state) => state.pendingToken);
  const [checks, setChecks] = useState<CheckItem[]>([]);
  const [server, setServer] = useState<PreflightData | null>(null);
  const [localFailures, setLocalFailures] = useState<PreflightBlockReason[]>([]);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  // Same-tick double taps bypass the React state, so claim needs its own guard.
  const claimInFlightRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  // Non-fatal notice (e.g. why the last claim was refused). Shown but it must not
  // disable "Saya siap": after a fresh check the next claim can succeed.
  const [notice, setNotice] = useState<string | null>(null);
  const [dnd, setDnd] = useState<DndState>(() => getDndState());
  // Set right before the claimed session clears pendingToken, so the guard effect
  // below does not bounce the student back to /token after a successful claim.
  const claimedRef = useRef(false);
  const mountedRef = useRef(true);

  // Leaving the screen without claiming must not leave a stale token behind for
  // a later session (the preflight guard would happily use it).
  useEffect(() => {
    return () => {
      if (!claimedRef.current) {
        useExamStore.getState().setPendingToken(null);
      }
    };
  }, []);

  const refreshDnd = useCallback((): void => {
    setDnd(getDndState());
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Do Not Disturb access can only be granted in system Settings, so re-read the
  // state when the student comes back to the app. This row is best effort only:
  // it never blocks the exam.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        refreshDnd();
      }
    });
    return () => subscription.remove();
  }, [refreshDnd]);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
      return;
    }
    if (!pendingToken && !claimedRef.current) {
      router.replace("/token");
    }
  }, [token, pendingToken, router]);

  const runChecks = useCallback(
    async (noticeMessage: string | null = null) => {
      setLoading(true);
      // A caller-provided notice (e.g. "claim refused, checking again") must stay
      // visible: the notice card is the only feedback a bounced student gets.
      setError(null);
      setNotice(noticeMessage);
      setServer(null);
      try {
        const native = runNativePreflight();
        // APK v11+: collect raw signals (incl. a ≈4 s accelerometer probe) so the
        // server can score the device instead of trusting one boolean. In Expo Go
        // / dev (no native module) this returns null, the request then omits
        // `signals`, and the server refuses to start a session at all: there is no
        // legacy boolean fallback since 9 Dec 2026.
        const probe = await runIntegrityProbe();
        refreshDnd();
        const batteryLevel = await Battery.getBatteryLevelAsync();
        const battery = batteryLevel < 0 ? 100 : Math.round(batteryLevel * 100);
        const net = await NetInfo.fetch();
        const online = net.isConnected !== false && net.isInternetReachable !== false;
        const offset = serverOffsetSeconds();
        const isEmulator = !Device.isDevice || (native.available && native.emulator);
        const multiWindow = native.available && native.multiWindow;
        const windowState = currentWindowState(native);
        const unsafeWindow = windowState !== "SAFE";
        const signatureValid = native.available && native.signatureValid;
        const signingConfigured = SERVER_SIGN_PUB.length > 0;
        const items: CheckItem[] = [
          {
            key: "device",
            label: "Perangkat asli (bukan emulator)",
            // APK v11+: the server scores the raw signals and owns the decision.
            // The local heuristic only warns so LONGGAR mode can still allow a
            // device the server accepts (server-authoritative, PLAN 14.2 #4).
            status: isEmulator ? "warn" : "ok",
            detail: isEmulator
              ? "Ciri emulator/VM terdeteksi. Server memutuskan boleh atau tidak."
              : `${Device.modelName ?? "Perangkat"} · Android ${Device.osVersion ?? "-"}`,
          },
          {
            key: "root",
            label: "Perangkat tidak di-root",
            status: native.available && native.rooted ? "warn" : "ok",
            detail:
              native.available && native.rooted
                ? "Root terdeteksi. Server memutuskan boleh atau tidak."
                : "Tidak ada akses root terdeteksi.",
          },
          {
            key: "ca",
            label: "Tanpa sertifikat CA pihak ketiga",
            status:
              native.available && (native.userCa || native.userCaCheckFailed) ? "warn" : "ok",
            detail: !native.available
              ? "Pemeriksaan tidak tersedia."
              : native.userCaCheckFailed
                ? "Pemeriksaan sertifikat tidak bisa dijalankan di HP ini. Kejadian ini dicatat pengawas."
                : native.userCa
                  ? "Sertifikat pengguna terdeteksi. Server memutuskan boleh atau tidak."
                  : "Tidak ada sertifikat pengguna.",
          },
          {
            key: "signature",
            label: "APK resmi dan tidak dimodifikasi",
            status: signatureValid ? "ok" : "fail",
            detail: signatureValid
              ? "Tanda tangan APK cocok."
              : native.available
                ? POPUP_COPY.preflight.signature
                : POPUP_COPY.preflight.module,
          },
          {
            key: "config",
            label: "Konfigurasi keamanan aplikasi",
            status: signingConfigured ? "ok" : "fail",
            detail: signingConfigured
              ? "Kunci verifikasi server terpasang."
              : "Kunci verifikasi server belum terpasang di APK. Minta pengawas membagikan APK resmi.",
          },
          {
            key: "window",
            label: "Satu layar penuh (tidak split-screen/aplikasi mengambang)",
            status: unsafeWindow ? "fail" : native.available ? "ok" : "warn",
            detail: unsafeWindow
              ? unsafeWindowMessage(windowState)
              : native.available
                ? "Aplikasi berjalan satu layar penuh."
                : "Pemeriksaan layar tidak tersedia di mode pengembangan.",
          },
          {
            key: "battery",
            label: "Baterai cukup",
            status:
              battery < BLOCK_BATTERY_BELOW
                ? "fail"
                : battery < MIN_BATTERY_DEFAULT
                  ? "warn"
                  : "ok",
            detail:
              battery < BLOCK_BATTERY_BELOW
                ? POPUP_COPY.preflight.battery
                : battery < MIN_BATTERY_DEFAULT
                  ? POPUP_COPY.lowBattery(battery)
                  : `Baterai ${battery}%.`,
          },
          {
            key: "network",
            label: "Jaringan tersedia",
            status: online ? "ok" : "warn",
            detail: online
              ? "Terhubung ke internet."
              : "Belum terhubung. Kamu masih bisa lanjut; overlay offline aktif saat ujian.",
          },
          {
            key: "clock",
            label: "Jam perangkat sesuai server",
            status: Math.abs(offset) > 90 ? "warn" : "ok",
            detail:
              Math.abs(offset) > 90
                ? "Jam perangkat berbeda dari server. Timer tetap mengikuti server."
                : "Jam perangkat sesuai server.",
          },
        ];
        const failures: PreflightBlockReason[] = [];
        // Emulator/VM is NOT decided locally: APK v11 sends raw signals and the
        // server's device_check_mode decides (a local block would ignore LONGGAR).
        if (!native.available) {
          failures.push("MODULE");
        } else if (!signatureValid) {
          failures.push("SIGNATURE");
        }
        if (!signingConfigured) {
          failures.push("MODULE");
        }
        if (multiWindow || unsafeWindow) {
          failures.push("MULTI_WINDOW");
        }
        if (battery < BLOCK_BATTERY_BELOW) {
          failures.push("BATTERY");
        }
        if (!mountedRef.current) {
          return;
        }
        setChecks(items);
        setLocalFailures(failures);

        if (!native.available || !token) {
          setServer(null);
          return;
        }
        // The server binds the single-use pass to this device (owner policy), so the
        // pass cannot be reused by another APK/installation for the same student.
        let deviceFp: string;
        try {
          deviceFp = await getDeviceFingerprint();
        } catch (caught) {
          // Without a stable device identity the server cannot bind the pass to
          // this phone, so stop here with the actionable native message.
          if (mountedRef.current) {
            setError(describeError(caught));
            setServer(null);
          }
          return;
        }
        const result = await apiRequest<PreflightData>("/app/preflight", {
          method: "POST",
          token,
          body: {
            // A failed CA lookup is reported as "not verified" rather than claiming
            // the device is clean; the server records the distinction in the audit.
            user_ca: native.userCa,
            ca_check_failed: native.userCaCheckFailed,
            multi_window: native.multiWindow,
            window_state: windowState,
            device_fp: deviceFp,
            signature_valid: signatureValid,
            battery,
            clock_offset: offset,
            // Tells the server which exam the device check belongs to, so the
            // teacher's activity log shows the exam name instead of an empty
            // column (owner decision 24 Dec 2026). Optional on the server.
            ...(pendingToken ? { token: pendingToken.trim().toUpperCase() } : {}),
            ...(probe ? { signals: probe.signals } : {}),
            ...(probe?.accel ? { accel: probe.accel } : {}),
          },
        });
        if (mountedRef.current) {
          setServer(result);
        }
      } catch (caught) {
        if (!mountedRef.current) {
          return;
        }
        setError(describeError(caught));
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [token, refreshDnd, pendingToken],
  );

  useEffect(() => {
    void runChecks();
  }, [runChecks]);

  const blockers = useMemo(() => {
    const list = new Set<PreflightBlockReason>(localFailures);
    for (const reason of server?.blokir ?? []) {
      list.add(reason);
    }
    return Array.from(list);
  }, [localFailures, server]);

  const blockerMessages = useMemo(() => {
    // Server-authored sentences win when present so the server and the screen
    // cannot tell the student different reasons.
    if (server?.pesan && server.pesan.length > 0) {
      return Array.from(new Set(server.pesan));
    }
    return Array.from(new Set(blockers.map((reason) => BLOCK_MESSAGES[reason])));
  }, [blockers, server]);

  const warnings = useMemo(() => {
    const list = [
      ...checks.filter((item) => item.status === "warn").map((item) => item.detail),
      ...(server?.peringatan ?? []),
    ];
    return Array.from(new Set(list));
  }, [checks, server]);

  /**
   * The local checklist only sees `Build.*` heuristics; the server may find
   * stronger evidence (e.g. a VMOS container whose Java Build fields are spoofed
   * but whose sensor/platform evidence is inconsistent). Once the server answers,
   * the matching row must show the server's decision instead of a green check, so
   * the screen never says "perangkat asli" while the server blocks the device.
   */
  const displayChecks = useMemo(() => {
    if (!server) {
      return checks;
    }
    const blocked = new Set<PreflightBlockReason>(server.blokir);
    const messageFor = (reason: PreflightBlockReason): string =>
      server.pesan.find((message) => message === BLOCK_MESSAGES[reason]) ??
      BLOCK_MESSAGES[reason];
    const forcedKey: Partial<Record<PreflightBlockReason, string>> = {
      EMULATOR: "device",
      ROOT: "root",
      CA_USER: "ca",
      SIGNATURE: "signature",
      MULTI_WINDOW: "window",
      BATTERY: "battery",
      MODULE: "config",
    };
    return checks.map((item) => {
      const reason = (Object.keys(forcedKey) as PreflightBlockReason[]).find(
        (candidate) => forcedKey[candidate] === item.key && blocked.has(candidate),
      );
      return reason
        ? { ...item, status: "fail" as const, detail: messageFor(reason) }
        : item;
    });
  }, [checks, server]);

  // A claim-time error (e.g. a transient integrity failure) leaves the server
  // preflight pass valid, so "Saya siap" stays tappable for a retry. Errors from
  // runChecks clear `server`, which already disables the button.
  const lolos = blockers.length === 0 && server?.lolos === true && !loading;

  const claim = async (): Promise<void> => {
    if (!token || !pendingToken || !lolos || claimInFlightRef.current) {
      return;
    }
    claimInFlightRef.current = true;
    setClaiming(true);
    setError(null);
    const keypair = newClaimKeypair();
    try {
      // Re-check the screen immediately before claiming: the previous check may
      // be seconds old and the student may have opened split-screen since.
      const freshNative = runNativePreflight();
      const windowState = currentWindowState(freshNative);
      if (windowState !== "SAFE") {
        const message = unsafeWindowMessage(windowState);
        setError(message);
        await runChecks(message);
        return;
      }
      const deviceFp = await getDeviceFingerprint();
      const attestation = await getAttestationProof({
        token,
        purpose: "CLAIM",
        subject: pendingToken.trim().toUpperCase(),
        clientPublicKey: keypair.publicKey,
        deviceFp,
      });
      const data = await apiRequest<ClaimData>("/app/exam/claim", {
        method: "POST",
        token,
        body: {
          token: pendingToken,
          client_ecdh_pub: keypair.publicKey,
          device_fp: deviceFp,
          window_state: windowState,
          ...attestation,
        },
      });
      const link = openClaimEnvelope(data, keypair);
      useExamStore.getState().startClaim(data, link);
      // Flip the guard before clearing pendingToken: the effect must not race the
      // navigation to /ujian and win with a redirect to /token.
      claimedRef.current = true;
      useExamStore.getState().setPendingToken(null);
      router.replace("/ujian");
    } catch (caught) {
      if (
        caught instanceof ApiError &&
        (caught.code === "SESI_KEDALUARSA" || caught.code === "SESI_DIPAKAI_PERANGKAT_LAIN")
      ) {
        // Single session-lost path in client.ts already cleared the session and
        // set the message; a local logout() would erase it (audit #89).
        router.replace("/login");
        return;
      }
      if (caught instanceof ApiError && caught.code === "TERKUNCI") {
        router.replace("/terkunci");
        return;
      }
      if (
        caught instanceof ApiError &&
        (caught.code === "INTEGRITAS_PERANGKAT_GAGAL" ||
          caught.code === "INTEGRITAS_TIDAK_TERSEDIA")
      ) {
        // Keep the preflight pass and pending token; the student can retry
        // "Saya siap" (a fresh challenge is requested on every attempt).
        setError(caught.message);
        return;
      }
      if (caught instanceof ApiError && caught.code === "PEMERIKSAAN_PERANGKAT_DIPERLUKAN") {
        // Server refused the claim (pass expired/used/bound elsewhere, or the
        // reported window was not safe). Run the checks again and keep showing
        // the server's reason instead of a generic message.
        await runChecks(caught.message);
        return;
      }
      setError(describeError(caught));
    } finally {
      keypair.privateKey.fill(0);
      claimInFlightRef.current = false;
      setClaiming(false);
    }
  };

  const dndAction =
    dnd.supported && !dnd.granted ? (
      <Button
        label={POPUP_COPY.notificationSilence.grant}
        variant="secondary"
        small
        fullWidth={false}
        onPress={openDndAccessSettings}
      />
    ) : undefined;

  return (
    <Screen>
      <ScreenHeader
        title="Periksa perangkat"
        subtitle="Token belum terpakai sampai kamu menekan Saya siap."
        onBack={() => router.back()}
      />

      <Card style={styles.checkCard}>
        {loading ? (
          <AppText variant="small">Memeriksa perangkat dan sensor...</AppText>
        ) : (
          <View style={styles.checkList}>
            {displayChecks.map((item) => (
              <ChecklistRow
                key={item.key}
                label={item.label}
                detail={item.detail}
                status={item.status}
              />
            ))}
            <ChecklistRow
              label="Mode senyap (Opsional)"
              status={dnd.granted ? "ok" : dnd.supported ? "warn" : "info"}
              detail={
                dnd.granted
                  ? POPUP_COPY.notificationSilence.granted
                  : dnd.supported
                    ? POPUP_COPY.notificationSilence.denied
                    : "Tidak tersedia di HP ini."
              }
              action={dndAction}
            >
              {dnd.supported && !dnd.granted ? (
                <AppText variant="caption" style={styles.dndBody}>
                  {POPUP_COPY.notificationSilence.body}
                </AppText>
              ) : null}
            </ChecklistRow>
          </View>
        )}
      </Card>

      {notice ? <Banner tone="info" message={notice} /> : null}

      {error ? (
        <Banner tone="danger" title="Pemeriksaan gagal" message={error} />
      ) : null}

      {warnings.length > 0 ? (
        <Banner tone="warning" title="Perhatian">
          {warnings.map((message) => (
            <AppText key={message} variant="small" style={styles.warningText}>
              {message}
            </AppText>
          ))}
        </Banner>
      ) : null}

      {blockerMessages.length > 0 ? (
        <Banner tone="danger" title="Tidak bisa memulai ujian">
          {blockerMessages.map((message) => (
            <AppText key={message} variant="small" style={styles.blockText}>
              {message}
            </AppText>
          ))}
        </Banner>
      ) : null}

      <View style={styles.actions}>
        <Button
          label="Saya siap"
          onPress={() => void claim()}
          disabled={!lolos}
          loading={claiming}
        />
        <Button
          label="Periksa ulang"
          variant="secondary"
          onPress={() => void runChecks()}
          disabled={loading || claiming}
        />
      </View>
      <AppText variant="caption" style={styles.footer}>
        Aplikasi memeriksa kondisi teknis perangkat (tanpa membaca isi HP) untuk menjaga kejujuran
        ujian. Sesi dimulai di server setelah kamu menekan Saya siap. Waktu berjalan sampai jadwal
        tutup, termasuk saat aplikasi ditutup.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  checkCard: { gap: spacing.sm },
  checkList: { gap: spacing.md },
  dndBody: { color: colors.text2, marginTop: spacing.xxs },
  warningText: { color: colors.warningText },
  blockText: { color: colors.dangerText },
  actions: { gap: spacing.xs },
  footer: { textAlign: "center" },
});
