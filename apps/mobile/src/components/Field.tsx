import { cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import type { TextInputProps } from "react-native";
import { StyleSheet, TextInput, View } from "react-native";
import { colors, fonts, radius, spacing } from "../theme";
import { AppText } from "./Typography";

interface AccessibleChildProps {
  accessibilityLabel?: string;
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  // The visual label is a sibling Text node; screen readers need it on the input
  // itself. Only fill the label when the caller did not set a specific one.
  const content =
    isValidElement<AccessibleChildProps>(children) && !children.props.accessibilityLabel
      ? cloneElement(children as ReactElement<AccessibleChildProps>, {
          accessibilityLabel: label,
        })
      : children;
  return (
    <View style={styles.wrapper}>
      <AppText variant="label">{label}</AppText>
      {content}
      {hint ? (
        <AppText variant="caption" style={styles.hint}>
          {hint}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="caption" style={styles.error}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

export function Input({ style, accessibilityLabel, onFocus, onBlur, ...props }: TextInputProps) {
  const [focused, setFocused] = useState(false);
  const handleFocus: NonNullable<TextInputProps["onFocus"]> = (event) => {
    setFocused(true);
    onFocus?.(event);
  };
  const handleBlur: NonNullable<TextInputProps["onBlur"]> = (event) => {
    setFocused(false);
    onBlur?.(event);
  };
  return (
    <TextInput
      {...props}
      accessibilityLabel={accessibilityLabel}
      onFocus={handleFocus}
      onBlur={handleBlur}
      style={[styles.input, focused && styles.inputFocused, style]}
      selectionColor={colors.primary}
      autoCorrect={false}
    />
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  inputFocused: {
    borderColor: colors.primary,
    // Soft ring is rendered as a shadow on iOS; Android keeps the accent border.
    shadowColor: colors.focusRing,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 3,
  },
  hint: { color: colors.text2 },
  error: { color: colors.dangerText },
});
