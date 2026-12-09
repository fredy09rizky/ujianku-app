import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { colors, fonts, spacing } from "../theme";
import { AppText } from "./Typography";

export type CheckStatus = "ok" | "warn" | "fail" | "info";

/** Screen-reader status words: the glyph alone is not spoken meaningfully. */
const STATUS_LABELS: Record<CheckStatus, string> = {
  ok: "Lulus",
  warn: "Perhatian",
  fail: "Gagal",
  info: "Informasi",
};

const statusTones: Record<
  CheckStatus,
  { background: string; border: string; text: string; glyph: string }
> = {
  ok: {
    background: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    glyph: "✓",
  },
  warn: {
    background: colors.warningBg,
    border: colors.warningBorder,
    text: colors.warningText,
    glyph: "!",
  },
  fail: {
    background: colors.dangerBg,
    border: colors.dangerBorder,
    text: colors.dangerText,
    glyph: "×",
  },
  info: {
    background: colors.surface,
    border: colors.border,
    text: colors.text2,
    glyph: "i",
  },
};

export function ChecklistRow({
  label,
  detail,
  status,
  action,
  children,
}: {
  label: string;
  detail?: string;
  status: CheckStatus;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const tone = statusTones[status];
  return (
    <View style={styles.row}>
      <View
        accessible
        accessibilityLabel={`Status: ${STATUS_LABELS[status]}`}
        style={[styles.icon, { backgroundColor: tone.background, borderColor: tone.border }]}
      >
        <AppText style={[styles.glyph, { color: tone.text }]}>{tone.glyph}</AppText>
      </View>
      <View style={styles.text}>
        <AppText variant="smallStrong">{label}</AppText>
        {detail ? (
          <AppText variant="caption" style={styles.detail}>
            {detail}
          </AppText>
        ) : null}
        {children}
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  icon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  glyph: { fontSize: 12, lineHeight: 16, fontFamily: fonts.semibold },
  text: { flex: 1, gap: 2 },
  detail: { color: colors.text2 },
  action: { marginTop: spacing.xxs },
});
