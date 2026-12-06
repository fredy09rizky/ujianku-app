import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { spacing } from "../theme";
import { AppText } from "./Typography";
import { Button } from "./Button";

/** Standard top-of-screen header: optional back button, title, subtitle, action. */
export function ScreenHeader({
  title,
  subtitle,
  onBack,
  action,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  action?: ReactNode;
}) {
  return (
    <View style={styles.wrapper}>
      {onBack || action ? (
        <View style={styles.topRow}>
          {onBack ? (
            <Button
              label="Kembali"
              variant="ghost"
              small
              fullWidth={false}
              onPress={onBack}
              accessibilityLabel="Kembali ke layar sebelumnya"
            />
          ) : (
            <View />
          )}
          {action}
        </View>
      ) : null}
      <AppText variant="title">{title}</AppText>
      {subtitle ? <AppText variant="small">{subtitle}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
    marginLeft: -14,
  },
});
