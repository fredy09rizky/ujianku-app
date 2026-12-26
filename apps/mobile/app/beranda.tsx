import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { ApiError } from "@ujianku/shared";
import type { ClaimData, SesiAktifInfo } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { getDeviceFingerprint } from "../src/lib/device";
import {
  formatRemaining,
  formatWibLabel,
  sessionStatusLabel,
  sessionStatusTone,
} from "../src/lib/format";
import { examCountdownTarget, examStatusView } from "../src/lib/examStatus";
import { newClaimKeypair, openClaimEnvelope } from "../src/lib/envelope";
import { getAttestationProof } from "../src/lib/integrity";
import { serverNowMs } from "../src/lib/serverTime";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { Badge } from "../src/components/Badge";
import { Banner } from "../src/components/Banner";
import { EmptyState } from "../src/components/EmptyState";
import { ExamCard, type ExamCardAction } from "../src/components/ExamCard";
import { Logo } from "../src/components/Logo";
import { Popup } from "../src/components/Popup";
import { Screen } from "../src/components/Screen";
import { SectionHeader } from "../src/components/SectionHeader";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

export default function BerandaPage() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const siswa = useAuthStore((state) => state.siswa);
  const ujian = useAuthStore((state) => state.ujian);
  const sesiAktif = useAuthStore((state) => state.sesiAktif);
  const refresh = useAuthStore((state) => state.refresh);
  const logout = useAuthStore((state) => state.logout);
  const message = useAuthStore((state) => state.message);
  const [refreshing, setRefreshing] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => serverNowMs());
  const autoResumeRef = useRef(false);
  // A resume in flight must never start twice: two successful resume calls would
  // push two /ujian screens, and the duplicate instance releases FLAG_SECURE and
  // the screen pin while the other one still believes it is protected.
  const resumeInFlightRef = useRef(false);
  const refreshedCountdownRef = useRef<Set<string>>(new Set());
  const startClaim = useExamStore((state) => state.startClaim);
  const clearExam = useExamStore((state) => state.clear);

  const hasCountdown = useMemo(
    () => ujian.some((exam) => examCountdownTarget(exam) !== null),
    [ujian],
  );

  useEffect(() => {
    if (!token) {
      router.replace("/login");
    }
  }, [token, router]);

  // One countdown ticker for the whole list; only runs while a card shows one.
  useEffect(() => {
    setNowMs(serverNowMs());
    if (!hasCountdown) {
      return;
    }
    const timer = setInterval(() => setNowMs(serverNowMs()), 1000);
    return () => clearInterval(timer);
  }, [hasCountdown, ujian]);

  // A countdown that reaches zero means the server phase changed (exam opened or
  // window closed). Ask the server instead of leaving a stale badge on screen.
  useEffect(() => {
    const due = ujian.find((exam) => {
      const target = examCountdownTarget(exam);
      return (
        target !== null &&
        Date.parse(target.targetIso) <= nowMs &&
        !refreshedCountdownRef.current.has(`${exam.id}:${target.targetIso}`)
      );
    });
    if (!due) {
      return;
    }
    const target = examCountdownTarget(due);
    if (target === null) {
      return;
    }
    refreshedCountdownRef.current.add(`${due.id}:${target.targetIso}`);
    void refresh().catch(() => undefined);
  }, [nowMs, ujian, refresh]);

  // N7 / PLAN 8.1: after the phone reboots the student should be taken straight
  // back to the running exam instead of having to find "Lanjutkan Ujian".
  useEffect(() => {
    if (autoResumeRef.current) {
      return;
    }
    if (!token || !siswa || !sesiAktif) {
      return;
    }
    if (sesiAktif.status !== "BERJALAN" && sesiAktif.status !== "TERPUTUS") {
      return;
    }
    autoResumeRef.current = true;
    void resume(sesiAktif);
    // resume is intentionally not in the dependency list: it is recreated on each
    // render and the guard above makes this a one-shot action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, siswa, sesiAktif]);

  const onRefresh = async (): Promise<void> => {
    setRefreshing(true);
    setError(null);
    try {
      await refresh();
      setNowMs(serverNowMs());
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setRefreshing(false);
    }
  };

  const resume = async (sesi: SesiAktifInfo): Promise<void> => {
    if (!token || resumeInFlightRef.current) {
      return;
    }
    resumeInFlightRef.current = true;
    setResuming(true);
    setError(null);
    const keypair = newClaimKeypair();
    try {
      const deviceFp = await getDeviceFingerprint();
      const attestation = await getAttestationProof({
        token,
        purpose: "RESUME",
        subject: sesi.sesi_id,
        clientPublicKey: keypair.publicKey,
        deviceFp,
      });
      const data = await apiRequest<ClaimData>("/app/exam/resume", {
        method: "POST",
        token,
        body: {
          sesi_id: sesi.sesi_id,
          client_ecdh_pub: keypair.publicKey,
          device_fp: deviceFp,
          ...attestation,
        },
      });
      const link = openClaimEnvelope(data, keypair);
      startClaim(data, link);
      // replace, not push: the home screen must not stay under the exam screen.
      router.replace("/ujian");
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "TERKUNCI") {
        router.replace({ pathname: "/terkunci", params: { sesi_id: sesi.sesi_id } });
      } else if (
        caught instanceof ApiError &&
        caught.code === "SESI_UJIAN_TIDAK_DITEMUKAN"
      ) {
        // The login is still valid; only this exam session is gone. Keep the
        // session, show the reason, and refresh the profile so the stale
        // "Lanjutkan ujian" card disappears.
        setError(caught.message);
        void refresh().catch(() => undefined);
      } else {
        setError(describeError(caught));
      }
    } finally {
      // PLAN 10.4 #2: never leave ephemeral key material behind, including on a
      // failed resume.
      keypair.privateKey.fill(0);
      resumeInFlightRef.current = false;
      setResuming(false);
    }
  };

  const doLogout = async (): Promise<void> => {
    setLogoutOpen(false);
    clearExam();
    await logout();
    router.replace("/login");
  };

  if (!siswa) {
    // A cached token without a profile (offline first launch, interrupted
    // restore) used to show "Memuat profil..." forever. Offer a retry and a way
    // back to the login screen instead.
    return (
      <Screen>
        <View style={styles.loading}>
          <AppText variant="subtitle">{error ? "Gagal memuat profil" : "Memuat profil"}</AppText>
          <AppText variant="small" style={styles.loadingText}>
            {error ?? "Menyiapkan data akunmu..."}
          </AppText>
          <Button
            label="Coba lagi"
            variant="secondary"
            onPress={() => void onRefresh()}
            loading={refreshing}
          />
          <Button label="Keluar" variant="ghost" onPress={() => void doLogout()} />
        </View>
      </Screen>
    );
  }

  const sessionInList =
    sesiAktif !== null && ujian.some((exam) => exam.id === sesiAktif.ujian_id);

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      <View style={styles.topBar}>
        <Logo size={30} withWordmark wordmarkSize={16} />
        <Button
          label="Keluar"
          variant="ghost"
          small
          fullWidth={false}
          onPress={() => setLogoutOpen(true)}
        />
      </View>

      <Card style={styles.identityCard}>
        <AppText variant="label">Siswa</AppText>
        <AppText variant="subtitle">{siswa.nama_display}</AppText>
        <AppText variant="small">
          {siswa.kelas_nama} · {siswa.jurusan_nama}
        </AppText>
        <AppText variant="caption">@{siswa.username}</AppText>
      </Card>

      {/* The ONLY token entry point in the app: under the identity card. */}
      <Card>
        <View style={styles.tokenRow}>
          <View style={styles.tokenText}>
            <AppText variant="bodyStrong">Token ujian</AppText>
            <AppText variant="small">
              {sesiAktif
                ? "Selesaikan sesi yang berjalan dulu."
                : "Masukkan 6 karakter dari kartu tokenmu."}
            </AppText>
          </View>
          <Button
            label="Isi token"
            variant="secondary"
            small
            fullWidth={false}
            onPress={() => router.push("/token")}
            disabled={Boolean(sesiAktif)}
          />
        </View>
      </Card>

      {message ? <Banner tone="warning" message={message} /> : null}
      {error ? (
        <Banner
          tone="danger"
          message={error}
          action={
            <Button
              label="Coba lagi"
              variant="secondary"
              small
              fullWidth={false}
              onPress={() => void onRefresh()}
            />
          }
        />
      ) : null}

      {sesiAktif && !sessionInList ? (
        <Card style={styles.sessionCard}>
          <View style={styles.sessionHeader}>
            <View style={styles.sessionTitle}>
              <AppText variant="label">Sesi ujian</AppText>
              <AppText variant="bodyStrong">{sesiAktif.ujian_judul}</AppText>
              <AppText variant="small">{sesiAktif.mapel}</AppText>
            </View>
            <Badge
              label={sessionStatusLabel(sesiAktif.status)}
              tone={sessionStatusTone(sesiAktif.status)}
              dot
            />
          </View>
          <AppText variant="caption">
            Mulai {formatWibLabel(sesiAktif.started_at)} · Batas {formatWibLabel(sesiAktif.ends_at)}
          </AppText>
          {sesiAktif.status === "TERKUNCI" ? (
            <Button
              label="Buka token cadangan"
              variant="danger"
              onPress={() =>
                router.push({ pathname: "/terkunci", params: { sesi_id: sesiAktif.sesi_id } })
              }
            />
          ) : (
            <Button
              label="Lanjutkan ujian"
              onPress={() => void resume(sesiAktif)}
              loading={resuming}
            />
          )}
        </Card>
      ) : null}

      <SectionHeader
        title="Ujian kelasmu"
        action={
          <Button
            label="Riwayat"
            variant="ghost"
            small
            fullWidth={false}
            onPress={() => router.push("/riwayat")}
          />
        }
      />

      {ujian.length === 0 ? (
        <EmptyState
          title="Belum ada ujian"
          message="Ujian akan muncul di sini setelah guru menugaskannya untuk kelasmu."
        />
      ) : (
        <View style={styles.examList}>
          {ujian.map((exam) => {
            const status = examStatusView(exam, sesiAktif);
            const target = examCountdownTarget(exam);
            const countdown = target
              ? {
                  label: target.label,
                  value: formatRemaining(
                    (Date.parse(target.targetIso) - nowMs) / 1000,
                  ),
                }
              : null;
            let action: ExamCardAction | null = null;
            if (status.action === "resume" && sesiAktif) {
              action = {
                label: "Lanjutkan ujian",
                onPress: () => void resume(sesiAktif),
                loading: resuming,
              };
            } else if (status.action === "locked" && sesiAktif) {
              action = {
                label: "Buka token cadangan",
                variant: "danger",
                onPress: () =>
                  router.push({
                    pathname: "/terkunci",
                    params: { sesi_id: sesiAktif.sesi_id },
                  }),
              };
            }
            return (
              <ExamCard
                key={exam.id}
                exam={exam}
                badge={{ label: status.label, tone: status.tone }}
                detail={status.detail}
                countdown={countdown}
                action={action}
              />
            );
          })}
        </View>
      )}

      <AppText variant="caption" style={styles.footer}>
        Jangan keluar aplikasi selama ujian berlangsung. Waktu ujian mengikuti server.
      </AppText>

      <Popup
        visible={logoutOpen}
        title="Keluar dari UjianKu?"
        body="Kamu perlu username dan password untuk masuk lagi. Jika ujian sedang berjalan, waktunya tetap berjalan."
        buttons={[
          { label: "Batal", onPress: () => setLogoutOpen(false), variant: "secondary" },
          { label: "Ya, keluar akun", onPress: () => void doLogout(), variant: "danger" },
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.xxl,
  },
  loadingText: { textAlign: "center", color: colors.text2 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  identityCard: { gap: spacing.xxs },
  tokenRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  tokenText: { flex: 1, flexShrink: 1, gap: spacing.xxs },
  sessionCard: { gap: spacing.sm },
  sessionHeader: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  sessionTitle: { flex: 1, flexShrink: 1, gap: spacing.xxs },
  examList: { gap: spacing.sm },
  footer: { textAlign: "center" },
});
