import { StyleSheet, View } from "react-native";
import { colors, radius, spacing } from "../theme";
import { AppText } from "./Typography";

export function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <View style={styles.card}>
      <AppText variant="bodyStrong">{title}</AppText>
      <AppText variant="small" style={styles.message}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.xxs,
  },
  message: { color: colors.text2 },
});
