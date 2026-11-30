import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { colors, radius } from "../theme";
import { AppText } from "./Typography";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "subtle";

const palette: Record<Variant, { background: string; text: string; border?: string }> = {
  primary: { background: colors.primary, text: colors.white },
  secondary: { background: colors.bg, text: colors.text, border: colors.border },
  ghost: { background: "transparent", text: colors.text2 },
  danger: { background: colors.danger, text: colors.white },
  subtle: { background: colors.primarySubtle, text: colors.primary },
};

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  icon,
  fullWidth = true,
  style,
  small = false,
}: {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const tone = palette[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive }}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: tone.background,
          borderColor: tone.border ?? "transparent",
          borderWidth: tone.border ? 1 : 0,
          opacity: inactive ? 0.5 : pressed ? 0.82 : 1,
          minHeight: small ? 44 : 48,
          paddingHorizontal: small ? 14 : 18,
          width: fullWidth ? "100%" : undefined,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={tone.text} />
      ) : (
        <View style={styles.row}>
          {icon}
          <AppText variant="button" style={[styles.label, { color: tone.text }]}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  // Long labels (e.g. "Lanjutkan dengan token cadangan") must wrap inside the
  // button instead of overflowing its bounds.
  label: { flexShrink: 1, textAlign: "center" },
});
