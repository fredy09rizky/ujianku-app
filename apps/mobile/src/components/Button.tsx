import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { colors, radius, touchTarget } from "../theme";
import { AppText } from "./Typography";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "subtle";

interface Tone {
  background: string;
  pressed: string;
  text: string;
  border?: string;
}

const palette: Record<Variant, Tone> = {
  primary: { background: colors.primary, pressed: colors.primaryHover, text: colors.white },
  secondary: {
    background: colors.bg,
    pressed: colors.surface,
    text: colors.text,
    border: colors.border,
  },
  ghost: { background: "transparent", pressed: colors.surface, text: colors.text2 },
  danger: { background: colors.danger, pressed: colors.dangerHover, text: colors.white },
  subtle: { background: colors.primarySubtle, pressed: colors.primaryBorder, text: colors.primary },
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
  accessibilityLabel,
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
  accessibilityLabel?: string;
}) {
  const tone = palette[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive }}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: pressed && !inactive ? tone.pressed : tone.background,
          borderColor: tone.border ?? "transparent",
          borderWidth: tone.border ? 1 : 0,
          opacity: inactive ? 0.5 : 1,
          minHeight: small ? touchTarget : 48,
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
  // Long labels must wrap inside the button instead of overflowing its bounds.
  label: { flexShrink: 1, textAlign: "center" },
});
