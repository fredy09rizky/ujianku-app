import { StyleSheet, View } from "react-native";
import { colors, radius, spacing } from "../theme";
import { AppText } from "./Typography";

type Tone = "neutral" | "primary" | "success" | "warning" | "danger" | "offline";

const tones: Record<Tone, { background: string; border: string; text: string }> = {
  neutral: { background: colors.surface, border: colors.border, text: colors.text2 },
  primary: { background: colors.primarySubtle, border: "#BFDBFE", text: colors.primary },
  success: { background: colors.successBg, border: "#BBF7D0", text: colors.success },
  warning: { background: colors.warningBg, border: "#FDE68A", text: colors.warning },
  danger: { background: colors.dangerBg, border: "#FECACA", text: colors.danger },
  offline: { background: "#F4F4F5", border: "#E4E4E7", text: colors.offline },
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
  text: { fontSize: 11, lineHeight: 16, fontFamily: "Inter_500Medium" },
});
