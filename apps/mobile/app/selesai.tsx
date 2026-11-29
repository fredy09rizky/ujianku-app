import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { APP_TAGLINE, formatWibHuman, POPUP_COPY } from "@ujianku/shared";
import type { EffectiveSesiStatus, FinishMode } from "@ujianku/shared";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { Screen } from "../src/components/Screen";
import { finishModeLabel, sessionStatusLabel } from "../src/lib/format";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

export default function FinishedPage() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    status?: string;
    mode?: string;
    submitted?: string;
    offline?: string;
  }>();
  const refresh = useAuthStore((state) => state.refresh);
  const ujian = useExamStore((state) => state.ujian);
  const startedAt = useExamStore((state) => state.startedAt);
  const endsAt = useExamStore((state) => state.endsAt);
  const storeStatus = useExamStore((state) => state.status);
  const storeSubmitted = useExamStore((state) => state.submittedDetected);
  const clearExam = useExamStore((state) => state.clear);

  const status = params.status ?? storeStatus ?? "SELESAI";
  const locked = status === "TERKUNCI";
  const timeUp = status === "WAKTU_HABIS" || locked;
  const submitted = params.submitted === "1" || storeSubmitted;
  const offline = params.offline === "1";
  const mode: FinishMode | null =
    params.mode === "MANUAL" ||
    params.mode === "AUTO" ||
    params.mode === "EXPIRED" ||
    params.mode === "LOCKED" ||
    params.mode === "ADMIN_CANCEL"
      ? params.mode
      : null;
  const effectiveStatus: EffectiveSesiStatus =
    status === "WAKTU_HABIS" || status === "TERKUNCI" || status === "DIBATALKAN"
      ? status
      : "SELESAI";

  useEffect(() => {
    void refresh().catch(() => undefined);
  }, [refresh]);

  const backToHome = (): void => {
    clearExam();
    router.replace("/beranda");
  };

  return (
    <Screen>
      <View style={styles.hero}>
        <View style={[styles.iconWrap, timeUp && styles.iconWrapWarning]}>
          <AppText style={[styles.icon, timeUp && styles.iconWarning]}>{timeUp ? "!" : "✓"}</AppText>
        </View>
        <AppText variant="title" style={styles.title}>
          {locked ? POPUP_COPY.locked.title : timeUp ? POPUP_COPY.timeUp.title : "Ujian selesai"}
        </AppText>
        <AppText variant="body" style={styles.body}>
          {locked
            ? "Ujianmu berakhir karena keluar aplikasi 3 kali. Hubungi pengawas bila perlu dilanjutkan dengan token cadangan."
            : timeUp
              ? POPUP_COPY.timeUp.body
              : "Jawabanmu sudah dicatat. Kamu bisa menutup aplikasi atau kembali ke beranda."}
        </AppText>
      </View>

      <Card style={styles.summary}>
        <AppText variant="subtitle">{ujian?.judul ?? "Ringkasan ujian"}</AppText>
        {ujian ? (
          <AppText variant="small">
            {ujian.mapel} · {ujian.durasi_menit} menit
          </AppText>
        ) : null}
        <View style={styles.divider} />
        <SummaryRow label="Status" value={sessionStatusLabel(effectiveStatus)} />
        <SummaryRow label="Mulai" value={startedAt ? `${formatWibHuman(startedAt)} WIB` : "-"} />
        <SummaryRow
          label="Batas waktu"
          value={endsAt ? `${formatWibHuman(endsAt)} WIB` : "-"}
        />
        <SummaryRow label="Mode selesai" value={finishModeLabel(mode)} />
        <SummaryRow
          label="Jawaban terkirim"
          value={submitted ? "Terdeteksi terkirim" : "Belum terdeteksi"}
        />
      </Card>

      {offline ? (
        <Card style={styles.offlineNote}>
          <AppText variant="smallStrong" style={styles.offlineTitle}>
            Ringkasan disimpan sementara
          </AppText>
          <AppText variant="small" style={styles.offlineText}>
            Koneksi terputus saat ujian berakhir. Server tetap menjadi sumber kebenaran dan akan
            mencatat status akhir saat aplikasi terhubung kembali.
          </AppText>
        </Card>
      ) : null}

      <Button label="Kembali ke Beranda" onPress={backToHome} style={styles.homeButton} />
      <AppText variant="caption" style={styles.footer}>
        {APP_TAGLINE}
      </AppText>
    </Screen>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" style={styles.rowLabel}>
        {label}
      </AppText>
      <AppText variant="smallStrong" style={styles.rowValue}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.lg },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.successBg,
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrapWarning: { backgroundColor: colors.warningBg },
  icon: { color: colors.success, fontSize: 30, lineHeight: 34, fontFamily: "Inter_600SemiBold" },
  iconWarning: { color: colors.warning },
  title: { textAlign: "center" },
  body: { textAlign: "center", color: colors.text2 },
  summary: { gap: 6, marginTop: spacing.sm },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  row: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  rowLabel: { flex: 1 },
  rowValue: { flex: 1.4, textAlign: "right" },
  offlineNote: {
    marginTop: spacing.sm,
    borderColor: "#FDE68A",
    backgroundColor: colors.warningBg,
    gap: 2,
  },
  offlineTitle: { color: "#92400E" },
  offlineText: { color: "#92400E" },
  homeButton: { marginTop: spacing.lg },
  footer: { textAlign: "center", marginTop: spacing.md },
});
