import { useEffect, useRef, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { ApiError } from "@ujianku/shared";
import type { ClaimData, SesiAktifInfo, UjianSiswa } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { getDeviceFingerprint } from "../src/lib/device";
import { formatWibLabel, sessionStatusLabel } from "../src/lib/format";
import { newClaimKeypair, openClaimEnvelope } from "../src/lib/envelope";
import { flushPendingFinish } from "../src/lib/pendingFinish";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { Badge } from "../src/components/Badge";
import { Popup } from "../src/components/Popup";
import { Screen } from "../src/components/Screen";
import { Logo } from "../src/components/Logo";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

function statusTone(status: SesiAktifInfo["status"]): "success" | "warning" | "danger" | "primary" {
  if (status === "TERKUNCI") {
    return "danger";
  }
  if (status === "TERPUTUS") {
    return "warning";
  }
  if (status === "SELESAI" || status === "WAKTU_HABIS") {
    return "primary";
  }
  return "success";
}

function ExamCard({
  exam,
  activeSession,
  resuming,
  onToken,
  onResume,
}: {
  exam: UjianSiswa;
  activeSession: SesiAktifInfo | null;
  resuming: boolean;
  onToken: () => void;
  onResume: () => void;
}) {
  const isActive = activeSession?.ujian_id === exam.id;
  const statusText = exam.sudah_selesai
    ? "Selesai"
    : isActive
      ? "Ujian berjalan"
      : exam.bisa_claim
        ? "Siap dimulai"
        : exam.status === "AKTIF"
          ? "Di luar jadwal"
          : "Belum aktif";
  const tone = exam.sudah_selesai
    ? "primary"
    : isActive
      ? "warning"
      : exam.bisa_claim
        ? "success"
        : "neutral";
  return (
    <Card>
      <View style={styles.examHeader}>
        <View style={styles.examTitleWrap}>
          <AppText variant="bodyStrong">{exam.judul}</AppText>
          <AppText variant="small">{exam.mapel}</AppText>
        </View>
        <Badge label={statusText} tone={tone} />
      </View>
      <View style={styles.examMeta}>
        <AppText variant="caption" style={styles.examMetaText}>
          {formatWibLabel(exam.window_start)} – {formatWibLabel(exam.window_end)}
        </AppText>
        <AppText variant="caption" style={styles.examMetaTail}>
          {exam.durasi_menit} menit
        </AppText>
      </View>
      {isActive ? (
        <Button label="Lanjutkan Ujian" onPress={onResume} loading={resuming} disabled={resuming} />
      ) : exam.bisa_claim ? (
        <Button label="Masukkan Token Ujian" variant="secondary" onPress={onToken} />
      ) : null}
    </Card>
  );
}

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
  const autoResumeRef = useRef(false);
  const startClaim = useExamStore((state) => state.startClaim);
  const clearExam = useExamStore((state) => state.clear);

  // N6: replay a finish that was queued while offline before doing anything else.
  useEffect(() => {
    if (!token) {
      return;
    }
    void flushPendingFinish(token)
      .then((cleared) => {
        if (cleared) {
          void refresh();
        }
      })
      .catch(() => undefined);
  }, [token, refresh]);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
    }
  }, [token, router]);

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
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setRefreshing(false);
    }
  };

  const resume = async (sesi: SesiAktifInfo): Promise<void> => {
    if (!token || resuming) {
      return;
    }
    setResuming(true);
    setError(null);
    const keypair = newClaimKeypair();
    try {
      const deviceFp = await getDeviceFingerprint();
      const data = await apiRequest<ClaimData>("/app/exam/resume", {
        method: "POST",
        token,
        body: {
          sesi_id: sesi.sesi_id,
          client_ecdh_pub: keypair.publicKey,
          device_fp: deviceFp,
        },
      });
      const link = openClaimEnvelope(data, keypair);
      startClaim(data, link);
      router.push("/ujian");
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "TERKUNCI") {
        router.push({ pathname: "/terkunci", params: { sesi_id: sesi.sesi_id } });
      } else {
        setError(describeError(caught));
      }
    } finally {
      // PLAN 10.4 #2: never leave ephemeral key material behind, including on
      // a failed resume.
      keypair.privateKey.fill(0);
      setResuming(false);
    }
  };

  const openLocked = (): void => {
    if (!sesiAktif) {
      return;
    }
    router.push({ pathname: "/terkunci", params: { sesi_id: sesiAktif.sesi_id } });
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
          <AppText variant="small">{error ?? "Memuat profil..."}</AppText>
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

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          tintColor={colors.primary}
        />
      }
    >
      <View style={styles.topBar}>
        <Logo size={34} withWordmark wordmarkSize={17} />
        <Button
          label="Keluar"
          variant="ghost"
          small
          fullWidth={false}
          onPress={() => setLogoutOpen(true)}
        />
      </View>

      <Card style={styles.profileCard}>
        <AppText variant="caption">Siswa</AppText>
        <AppText variant="subtitle">{siswa.nama_display}</AppText>
        <AppText variant="small">
          {siswa.kelas_nama} · {siswa.jurusan_nama}
        </AppText>
        <AppText variant="caption">@{siswa.username}</AppText>
      </Card>

      {message ? (
        <View style={styles.alert}>
          <AppText variant="smallStrong" style={styles.alertText}>
            {message}
          </AppText>
        </View>
      ) : null}
      {error ? (
        <View style={styles.alert}>
          <AppText variant="smallStrong" style={styles.alertText}>
            {error}
          </AppText>
        </View>
      ) : null}

      {sesiAktif ? (
        <Card style={styles.activeCard}>
          <View style={styles.examHeader}>
            <View style={styles.examTitleWrap}>
              <AppText variant="caption">Sesi ujian</AppText>
              <AppText variant="bodyStrong">{sesiAktif.ujian_judul}</AppText>
              <AppText variant="small">{sesiAktif.mapel}</AppText>
            </View>
            <Badge label={sessionStatusLabel(sesiAktif.status)} tone={statusTone(sesiAktif.status)} />
          </View>
          <AppText variant="caption">
            Mulai {formatWibLabel(sesiAktif.started_at)} · Batas waktu{" "}
            {formatWibLabel(sesiAktif.ends_at)}
          </AppText>
          {sesiAktif.status === "TERKUNCI" ? (
            <Button label="Lanjutkan dengan token cadangan" onPress={openLocked} />
          ) : (
            <Button
              label="Lanjutkan Ujian"
              onPress={() => void resume(sesiAktif)}
              loading={resuming}
            />
          )}
        </Card>
      ) : (
        <Button
          label="Masukkan Token Ujian"
          onPress={() => router.push("/token")}
          style={styles.tokenButton}
        />
      )}

      <View style={styles.sectionHeader}>
        <AppText variant="subtitle" style={styles.sectionTitle}>
          Ujian kelasmu
        </AppText>
        <Button
          label="Riwayat"
          variant="ghost"
          small
          fullWidth={false}
          style={styles.sectionAction}
          onPress={() => router.push("/riwayat")}
        />
      </View>

      {ujian.length === 0 ? (
        <Card style={styles.emptyCard}>
          <AppText variant="bodyStrong">Belum ada ujian</AppText>
          <AppText variant="small" style={styles.emptyText}>
            Ujian akan muncul di sini setelah guru menugaskannya untuk kelasmu.
          </AppText>
        </Card>
      ) : (
        <View style={styles.examList}>
          {ujian.map((exam) => (
            <ExamCard
              key={exam.id}
              exam={exam}
              activeSession={sesiAktif}
              resuming={resuming}
              onToken={() => router.push("/token")}
              onResume={() => {
                if (!sesiAktif) {
                  return;
                }
                void resume(sesiAktif);
              }}
            />
          ))}
        </View>
      )}

      <AppText variant="caption" style={styles.footer}>
        Jangan keluar aplikasi selama ujian berjalan. Keluar berulang kali membuat ujianmu
        terkunci.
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
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  profileCard: { gap: 2, marginBottom: spacing.md },
  alert: {
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerBg,
    borderRadius: 8,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  alertText: { color: colors.dangerText },
  activeCard: { gap: spacing.sm, marginBottom: spacing.md, borderColor: colors.warningBorder },
  tokenButton: { marginBottom: spacing.md },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  // The section title must yield space to the trailing action instead of
  // overflowing the screen edge.
  sectionTitle: { flex: 1, flexShrink: 1 },
  sectionAction: { flexShrink: 0 },
  examList: { gap: spacing.sm },
  examHeader: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  examTitleWrap: { flex: 1, flexShrink: 1, gap: 2 },
  examMeta: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.sm, marginVertical: spacing.sm },
  // The WIB-labelled range is long, so it must be allowed to shrink and wrap
  // instead of pushing the duration label out of the card.
  examMetaText: { flex: 1, flexShrink: 1 },
  // The duration is short and must never be compressed by the range.
  examMetaTail: { flexShrink: 0 },
  emptyCard: { gap: spacing.xs },
  emptyText: { color: colors.text2 },
  footer: { textAlign: "center", marginTop: spacing.xl },
});
