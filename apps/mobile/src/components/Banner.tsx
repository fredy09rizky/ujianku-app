import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { colors, radius, spacing } from "../theme";
import { AppText } from "./Typography";

export type BannerTone = "info" | "success" | "warning" | "danger";

const tones: Record<
  BannerTone,
  { background: string; border: string; text: string; accent: string }
> = {
  info: {
    background: colors.primarySubtle,
    border: colors.primaryBorder,
    text: colors.primary,
    accent: colors.primary,
  },
  success: {
    background: colors.successBg,
    border: colors.successBorder,
    text: colors.successText,
    accent: colors.success,
  },
  warning: {
    background: colors.warningBg,
    border: colors.warningBorder,
    text: colors.warningText,
    accent: colors.warning,
  },
  danger: {
    background: colors.dangerBg,
    border: colors.dangerBorder,
    text: colors.dangerText,
    accent: colors.danger,
  },
};

export function Banner({
  tone = "info",
  title,
  message,
  action,
  children,
}: {
  tone?: BannerTone;
  title?: string;
  message?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const palette = tones[tone];
  return (
    <View
      accessibilityLiveRegion={tone === "danger" ? "assertive" : "polite"}
      style={[styles.banner, { backgroundColor: palette.background, borderColor: palette.border }]}
    >
      <View style={[styles.accent, { backgroundColor: palette.accent }]} />
      <View style={styles.content}>
        {title ? (
          <AppText variant="smallStrong" style={{ color: palette.text }}>
            {title}
          </AppText>
        ) : null}
        {message ? (
          <AppText variant="small" style={{ color: palette.text }}>
            {message}
          </AppText>
        ) : null}
        {children}
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: radius.sm,
    overflow: "hidden",
  },
  accent: { width: 3 },
  content: { flex: 1, gap: spacing.xxs, padding: spacing.sm, paddingLeft: spacing.sm + 1 },
  action: { marginTop: spacing.xxs, alignItems: "flex-start" },
});
