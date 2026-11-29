import { useEffect, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { ApiError, formatWibHuman, POPUP_COPY } from "@ujianku/shared";
import type { ClaimData, SesiAktifInfo, UjianSiswa } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { getDeviceFingerprint } from "../src/lib/device";
import { sessionStatusLabel } from "../src/lib/format";
import { newClaimKeypair, openClaimEnvelope } from "../src/lib/envelope";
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
  onToken,
  onResume,
}: {
  exam: UjianSiswa;
  activeSession: SesiAktifInfo | null;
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
        <AppText variant="caption">
          {formatWibHuman(exam.window_start)} – {formatWibHuman(exam.window_end)} WIB
        </AppText>
        <AppText variant="caption">{exam.durasi_menit} menit</AppText>
      </View>
      {isActive ? (
        <Button label="Lanjutkan Ujian" onPress={onResume} />
      ) : exam.bisa_claim ? (
        <Button label="Masukkan Token" variant="secondary" onPress={onToken} />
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
  const startClaim = useExamStore((state) => state.startClaim);
  const clearExam = useExamStore((state) => state.clear);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
    }
  }, [token, router]);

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
    if (!token) {
      return;
    }
    setResuming(true);
    setError(null);
    try {
      const keypair = newClaimKeypair();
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
        router.push("/terkunci");
      } else {
        setError(describeError(caught));
      }
    } finally {
      setResuming(false);
    }
  };

  const openLocked = (): void => {
    if (!sesiAktif) {
      return;
    }
    router.push("/terkunci");
  };

  const doLogout = async (): Promise<void> => {
    setLogoutOpen(false);
    clearExam();
    await logout();
    router.replace("/login");
  };

  if (!siswa) {
    return (
      <Screen>
        <View style={styles.loading}>
          <AppText variant="small">Memuat profil...</AppText>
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
            Mulai {formatWibHuman(sesiAktif.started_at)} · berakhir{" "}
            {formatWibHuman(sesiAktif.ends_at)} WIB
          </AppText>
          {sesiAktif.status === "TERKUNCI" ? (
            <Button label="Buka layar terkunci" onPress={openLocked} />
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
        <AppText variant="subtitle">Ujian kelasmu</AppText>
        <Button
          label="Riwayat"
          variant="ghost"
          small
          fullWidth={false}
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
        {POPUP_COPY.keepInside}
      </AppText>

      <Popup
        visible={logoutOpen}
        title="Keluar dari UjianKu?"
        body="Kamu perlu username dan password untuk masuk lagi. Jika ujian sedang berjalan, waktu tetap berjalan di server."
        buttons={[
          { label: "Batal", onPress: () => setLogoutOpen(false), variant: "secondary" },
          { label: "Ya, keluar", onPress: () => void doLogout(), variant: "danger" },
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  profileCard: { gap: 2, marginBottom: spacing.md },
  alert: {
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: colors.dangerBg,
    borderRadius: 8,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  alertText: { color: "#991B1B" },
  activeCard: { gap: spacing.sm, marginBottom: spacing.md, borderColor: "#FDE68A" },
  tokenButton: { marginBottom: spacing.md },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  examList: { gap: spacing.sm },
  examHeader: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  examTitleWrap: { flex: 1, gap: 2 },
  examMeta: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm, marginVertical: spacing.sm },
  emptyCard: { gap: spacing.xs },
  emptyText: { color: colors.text2 },
  footer: { textAlign: "center", marginTop: spacing.xl, color: colors.text3 },
});
