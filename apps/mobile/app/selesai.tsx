import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { APP_TAGLINE, POPUP_COPY } from "@ujianku/shared";
import type { EffectiveSesiStatus, FinishMode } from "@ujianku/shared";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { Screen } from "../src/components/Screen";
import { formatWibLabel, formatWibOrDash, finishModeLabel, sessionStatusLabel } from "../src/lib/format";
import { flushPendingFinish } from "../src/lib/pendingFinish";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

export default function FinishedPage() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    status?: string;
    mode?: string;
    submitted?: string;
    offline?: string;
    finished?: string;
  }>();
  const refresh = useAuthStore((state) => state.refresh);
  const activeSession = useAuthStore((state) => state.sesiAktif);
  const ujian = useExamStore((state) => state.ujian);
  const startedAt = useExamStore((state) => state.startedAt);
  const endsAt = useExamStore((state) => state.endsAt);
  const finishedAt = useExamStore((state) => state.finishedAt);
  const storeStatus = useExamStore((state) => state.status);
  const storeSubmitted = useExamStore((state) => state.submittedDetected);
  const maxExitForced = useExamStore((state) => state.maxExitForced);
  const maxExitLimit = activeSession?.max_exit_forced ?? maxExitForced;
  const clearExam = useExamStore((state) => state.clear);

  const status = params.status ?? storeStatus ?? "SELESAI";
  const locked = status === "TERKUNCI";
  const cancelled = status === "DIBATALKAN";
  const timeUp = status === "WAKTU_HABIS" || locked;
  const submitted = params.submitted === "1" || storeSubmitted;
  const offline = params.offline === "1";
  const finishedLabel = formatWibOrDash(finishedAt ?? params.finished ?? null);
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
    const token = useAuthStore.getState().token;
    if (token) {
      // Replay a finish queued while offline (N6); refresh the profile afterwards
      // so the summary reflects the server's final status.
      void flushPendingFinish(token)
        .then(() => refresh())
        .catch(() => undefined);
      return;
    }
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
          {locked
            ? POPUP_COPY.locked.title
            : cancelled
              ? "Ujian dibatalkan"
              : timeUp
                ? POPUP_COPY.timeUp.title
                : "Ujian selesai"}
        </AppText>
        <AppText variant="body" style={styles.body}>
          {locked
            ? `Ujianmu terkunci karena kamu keluar aplikasi ${maxExitLimit} kali. Minta token cadangan kepada pengawas bila ujian perlu dilanjutkan.`
            : cancelled
              ? "Pengawas membatalkan ujian ini. Jawaban yang sudah kamu kirim di form tetap tersimpan di sana; waktu ujian tidak berjalan lagi."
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
        <SummaryRow label="Mulai" value={startedAt ? formatWibLabel(startedAt) : "-"} />
        <SummaryRow label="Selesai" value={finishedLabel} />
        <SummaryRow
          label="Batas waktu"
          value={endsAt ? formatWibLabel(endsAt) : "-"}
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
            Koneksi terputus saat ujian berakhir. Status akhir akan dicatat otomatis saat aplikasi
            tersambung kembali ke internet.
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
  // Both columns are text, and the value carries a WIB-labelled timestamp, so
  // both sides must be allowed to shrink and wrap instead of overflowing.
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  rowLabel: { flex: 1, flexShrink: 1 },
  rowValue: { flex: 1.4, flexShrink: 1, textAlign: "right" },
  offlineNote: {
    marginTop: spacing.sm,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningBg,
    gap: 2,
  },
  offlineTitle: { color: colors.warningText },
  offlineText: { color: colors.warningText },
  homeButton: { marginTop: spacing.lg },
  footer: { textAlign: "center", marginTop: spacing.md },
});
