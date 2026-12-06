import { StyleSheet, View } from "react-native";
import type { UjianSiswa } from "@ujianku/shared";
import { colors, radius, spacing } from "../theme";
import { AppText } from "./Typography";
import { Badge, type BadgeTone } from "./Badge";
import { Button } from "./Button";
import { formatWibLabel } from "../lib/format";

export interface ExamCardAction {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger";
  loading?: boolean;
  disabled?: boolean;
}

export interface ExamCountdown {
  label: string;
  value: string;
}

/**
 * One exam row in "Ujian kelasmu" / the token screen. The badge and the optional
 * single action are derived by `lib/examStatus.ts`; this component only renders.
 */
export function ExamCard({
  exam,
  badge,
  detail,
  countdown,
  action,
}: {
  exam: UjianSiswa;
  badge: { label: string; tone: BadgeTone };
  detail?: string | null;
  countdown?: ExamCountdown | null;
  action?: ExamCardAction | null;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <AppText variant="bodyStrong">{exam.judul}</AppText>
          <AppText variant="caption" style={styles.mapel}>
            {exam.mapel}
          </AppText>
        </View>
        <Badge label={badge.label} tone={badge.tone} dot />
      </View>

      <View style={styles.schedule}>
        <View style={styles.scheduleRow}>
          <AppText variant="caption" style={styles.scheduleLabel}>
            Buka
          </AppText>
          <AppText variant="small" style={styles.scheduleValue}>
            {formatWibLabel(exam.window_start)}
          </AppText>
        </View>
        <View style={styles.scheduleRow}>
          <AppText variant="caption" style={styles.scheduleLabel}>
            Tutup
          </AppText>
          <AppText variant="small" style={styles.scheduleValue}>
            {formatWibLabel(exam.window_end)}
          </AppText>
        </View>
      </View>

      {detail ? (
        <AppText variant="small" style={styles.detail}>
          {detail}
        </AppText>
      ) : null}

      {countdown ? (
        <View style={styles.countdown}>
          <AppText variant="caption">{countdown.label}</AppText>
          <AppText variant="mono" style={styles.countdownValue}>
            {countdown.value}
          </AppText>
        </View>
      ) : null}

      {action ? (
        <Button
          label={action.label}
          onPress={action.onPress}
          variant={action.variant ?? "primary"}
          loading={action.loading}
          disabled={action.disabled}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  header: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  titleWrap: { flex: 1, flexShrink: 1, gap: 1 },
  mapel: { color: colors.text2 },
  schedule: { gap: 2 },
  scheduleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.xs },
  scheduleLabel: { width: 42, color: colors.text2 },
  scheduleValue: { flex: 1, flexShrink: 1, color: colors.text },
  detail: { color: colors.text2 },
  countdown: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  countdownValue: { color: colors.text, fontSize: 14, lineHeight: 18 },
  action: { marginTop: spacing.xxs },
});
