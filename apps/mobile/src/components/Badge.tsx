import { StyleSheet, View } from "react-native";
import { colors, fonts, radius, spacing } from "../theme";
import { AppText } from "./Typography";

export type BadgeTone = "neutral" | "primary" | "success" | "warning" | "danger" | "offline";

const tones: Record<BadgeTone, { background: string; border: string; text: string }> = {
  neutral: { background: colors.surface, border: colors.border, text: colors.text2 },
  primary: {
    background: colors.primarySubtle,
    border: colors.primaryBorder,
    text: colors.primary,
  },
  // PLAN 12.2 derived tokens: base status colours are too light as badge text.
  success: {
    background: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
  },
  warning: {
    background: colors.warningBg,
    border: colors.warningBorder,
    text: colors.warningText,
  },
  danger: { background: colors.dangerBg, border: colors.dangerBorder, text: colors.dangerText },
  offline: { background: colors.offlineBg, border: colors.offlineBorder, text: colors.text2 },
};

export function Badge({
  label,
  tone = "neutral",
  dot = false,
}: {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
}) {
  const palette = tones[tone];
  return (
    <View
      style={[styles.badge, { backgroundColor: palette.background, borderColor: palette.border }]}
    >
      {dot ? <View style={[styles.dot, { backgroundColor: palette.text }]} /> : null}
      <AppText style={[styles.text, { color: palette.text }]}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs,
    // Badges sit next to long dynamic titles; keep their intrinsic width so the
    // neighbouring text is the element that wraps.
    flexShrink: 0,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontSize: 12, lineHeight: 16, fontFamily: fonts.medium, letterSpacing: -0.1 },
});
