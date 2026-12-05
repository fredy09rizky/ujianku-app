import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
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
    isValidElement<AccessibleChildProps>(children) &&
    !children.props.accessibilityLabel
      ? cloneElement(children as ReactElement<AccessibleChildProps>, {
          accessibilityLabel: label,
        })
      : children;
  return (
    <View style={styles.wrapper}>
      <AppText variant="label" style={styles.label}>
        {label}
      </AppText>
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

export function Input({ style, accessibilityLabel, ...props }: TextInputProps) {
  return (
    <TextInput
      {...props}
      accessibilityLabel={accessibilityLabel}
      style={[styles.input, style]}
      selectionColor={colors.primary}
      autoCorrect={false}
    />
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 6 },
  label: { marginBottom: 0 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.bg,
  },
  hint: { color: colors.text3 },
  error: { color: colors.dangerText },
});
