import { StyleSheet, View } from "react-native";
import { colors, fonts, radius, spacing } from "../theme";
import { AppText } from "./Typography";

type Tone = "neutral" | "primary" | "success" | "warning" | "danger" | "offline";

const tones: Record<Tone, { background: string; border: string; text: string }> = {
  neutral: { background: colors.surface, border: colors.border, text: colors.text2 },
  primary: { background: colors.primarySubtle, border: colors.primaryBorder, text: colors.primary },
  // PLAN 12.2 derived tokens: base status colours are too light on their own
  // background (≈3.1–3.2:1) for badge text.
  success: { background: colors.successBg, border: colors.successBorder, text: colors.successText },
  warning: { background: colors.warningBg, border: colors.warningBorder, text: colors.warningText },
  danger: { background: colors.dangerBg, border: colors.dangerBorder, text: colors.dangerText },
  offline: { background: colors.offlineBg, border: colors.offlineBorder, text: colors.text2 },
};

export function Badge({ label, tone = "neutral" }: { label: string; tone?: Tone }) {
  const palette = tones[tone];
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: palette.background, borderColor: palette.border },
      ]}
    >
      <AppText style={[styles.text, { color: palette.text }]}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    alignSelf: "flex-start",
    // Badges sit next to long dynamic titles in rows; keep their intrinsic
    // width so the neighbouring text is the element that wraps.
    flexShrink: 0,
  },
  text: { fontSize: 12, lineHeight: 16, fontFamily: fonts.medium },
});
