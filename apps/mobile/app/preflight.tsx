import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as Battery from "expo-battery";
import NetInfo from "@react-native-community/netinfo";
import * as Device from "expo-device";
import { ApiError, BLOCK_BATTERY_BELOW, MIN_BATTERY_DEFAULT, POPUP_COPY } from "@ujianku/shared";
import type { ClaimData, PreflightBlockReason, PreflightData } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { SERVER_SIGN_PUB } from "../src/config";
import { getDeviceFingerprint, runNativePreflight } from "../src/lib/device";
import { newClaimKeypair, openClaimEnvelope } from "../src/lib/envelope";
import { classifyWindow } from "../src/lib/windowGuard";
import { serverOffsetSeconds } from "../src/lib/serverTime";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { Screen } from "../src/components/Screen";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

type CheckStatus = "ok" | "warn" | "fail";

interface CheckItem {
  key: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

function statusColor(status: CheckStatus): string {
  if (status === "ok") {
    return colors.success;
  }
  if (status === "warn") {
    return colors.warning;
  }
  return colors.danger;
}

function statusIcon(status: CheckStatus): string {
  if (status === "ok") {
    return "✓";
  }
  if (status === "warn") {
    return "!";
  }
  return "×";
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
  const [error, setError] = useState<string | null>(null);
  // Non-fatal notice (e.g. why the last claim was refused). Shown but it must not
  // disable "Saya Siap": after a fresh check the next claim can succeed.
  const [notice, setNotice] = useState<string | null>(null);
  // Set right before the claimed session clears pendingToken, so the guard effect
  // below does not bounce the student back to /token after a successful claim.
  const claimedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
      return;
    }
    if (!pendingToken && !claimedRef.current) {
      router.replace("/token");
    }
  }, [token, pendingToken, router]);

  const runChecks = useCallback(async (noticeMessage: string | null = null) => {
    setLoading(true);
    // A caller-provided notice (e.g. "claim refused, checking again") must stay
    // visible: the notice card is the only feedback a bounced student gets.
    setError(null);
    setNotice(noticeMessage);
    setServer(null);
    try {
      const native = runNativePreflight();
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
          status: isEmulator ? "fail" : "ok",
          detail: isEmulator
            ? "Emulator/VM terdeteksi."
            : `${Device.modelName ?? "Perangkat"} · Android ${Device.osVersion ?? "-"}`,
        },
        {
          key: "root",
          label: "Perangkat tidak di-root",
          status: native.available && native.rooted ? "warn" : "ok",
          detail: native.available && native.rooted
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
            : "Belum terhubung. Kamu masih bisa lanjut, overlay offline akan aktif saat ujian.",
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
      if (isEmulator) {
        failures.push("EMULATOR");
      }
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
      let deviceFp: string | null = null;
      try {
        deviceFp = await getDeviceFingerprint();
      } catch {
        deviceFp = null;
      }
      const result = await apiRequest<PreflightData>("/app/preflight", {
        method: "POST",
        token,
        body: {
          emulator: isEmulator,
          root: native.rooted,
          // A failed CA lookup is reported as "not verified" rather than claiming
          // the device is clean; the server records the distinction in the audit.
          user_ca: native.userCa,
          ca_check_failed: native.userCaCheckFailed,
          multi_window: native.multiWindow,
          window_state: windowState,
          ...(deviceFp ? { device_fp: deviceFp } : {}),
          signature_valid: signatureValid,
          battery,
          clock_offset: offset,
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
  }, [token]);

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

  const lolos = blockers.length === 0 && server?.lolos === true && !loading && !error;

  const claim = async (): Promise<void> => {
    if (!token || !pendingToken || !lolos) {
      return;
    }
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
      const data = await apiRequest<ClaimData>("/app/exam/claim", {
        method: "POST",
        token,
        body: {
          token: pendingToken,
          client_ecdh_pub: keypair.publicKey,
          device_fp: deviceFp,
          window_state: windowState,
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
      setClaiming(false);
    }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Button
          label="Kembali"
          variant="ghost"
          small
          fullWidth={false}
          onPress={() => router.back()}
        />
      </View>
      <AppText variant="title">Pemeriksaan Perangkat</AppText>
      <AppText variant="small" style={styles.subtitle}>
        Semua pemeriksaan dilakukan sebelum ujian dimulai. Token belum dipakai sampai kamu menekan
        &ldquo;Saya Siap&rdquo;.
      </AppText>

      <Card style={styles.checkCard}>
        {loading ? (
          <AppText variant="small">Memeriksa perangkat...</AppText>
        ) : (
          <View style={styles.checkList}>
            {checks.map((item) => (
              <View key={item.key} style={styles.checkRow}>
                <View style={[styles.checkIcon, { backgroundColor: statusColor(item.status) }]}>
                  <AppText style={styles.checkIconText}>{statusIcon(item.status)}</AppText>
                </View>
                <View style={styles.checkText}>
                  <AppText variant="smallStrong">{item.label}</AppText>
                  <AppText variant="caption">{item.detail}</AppText>
                </View>
              </View>
            ))}
          </View>
        )}
      </Card>

      {notice ? (
        <Card style={[styles.noticeCard, styles.cardSpacing]}>
          <AppText variant="small" style={styles.noticeText}>
            {notice}
          </AppText>
        </Card>
      ) : null}

      {error ? (
        <Card style={[styles.errorCard, styles.cardSpacing]}>
          <AppText variant="smallStrong" style={styles.errorTitle}>
            Pemeriksaan gagal
          </AppText>
          <AppText variant="small" style={styles.errorText}>
            {error}
          </AppText>
          <Button label="Periksa ulang" variant="secondary" onPress={() => void runChecks()} />
        </Card>
      ) : null}

      {warnings.length > 0 ? (
        <Card style={[styles.warningCard, styles.cardSpacing]}>
          <AppText variant="smallStrong" style={styles.warningTitle}>
            Perhatian
          </AppText>
          {warnings.map((message) => (
            <AppText key={message} variant="small" style={styles.warningText}>
              {message}
            </AppText>
          ))}
        </Card>
      ) : null}

      {blockerMessages.length > 0 ? (
        <Card style={[styles.blockCard, styles.cardSpacing]}>
          <AppText variant="smallStrong" style={styles.blockTitle}>
            Tidak bisa memulai ujian
          </AppText>
          {blockerMessages.map((message) => (
            <AppText key={message} variant="small" style={styles.blockText}>
              {message}
            </AppText>
          ))}
        </Card>
      ) : null}

      <View style={styles.actions}>
        <Button
          label="Saya Siap"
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
        Dengan menekan &ldquo;Saya Siap&rdquo;, sesi ujian dimulai di server. Waktu berjalan sampai
        batas yang ditentukan, termasuk saat aplikasi ditutup.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: "flex-start", marginBottom: spacing.sm },
  subtitle: { marginTop: spacing.xs, marginBottom: spacing.lg, color: colors.text2 },
  checkCard: { gap: spacing.sm },
  checkList: { gap: spacing.md },
  checkRow: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  checkIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkIconText: { color: colors.white, fontSize: 13, lineHeight: 16, fontFamily: "Inter_600SemiBold" },
  checkText: { flex: 1, gap: 1 },
  cardSpacing: { marginTop: spacing.sm },
  noticeCard: { gap: spacing.xs, borderColor: colors.border, backgroundColor: colors.surface },
  noticeText: { color: colors.text2 },
  errorCard: { gap: spacing.sm, borderColor: colors.dangerBorder, backgroundColor: colors.dangerBg },
  errorTitle: { color: colors.dangerText },
  errorText: { color: colors.dangerText },
  warningCard: { gap: spacing.xs, borderColor: colors.warningBorder, backgroundColor: colors.warningBg },
  warningTitle: { color: colors.warningText },
  warningText: { color: colors.warningText },
  blockCard: { gap: spacing.xs, borderColor: colors.dangerBorder, backgroundColor: colors.dangerBg },
  blockTitle: { color: colors.dangerText },
  blockText: { color: colors.dangerText },
  actions: { gap: spacing.sm, marginTop: spacing.lg },
  footer: { textAlign: "center", marginTop: spacing.md },
});
