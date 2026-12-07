import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cardShadow, colors, radius, spacing } from "../theme";
import { AppText } from "./Typography";
import { Button } from "./Button";

/**
 * Bottom sheet built from a plain Modal. Used for the QR scanner; deliberately
 * light (no gesture library, no animation beyond the platform slide).
 */
export function Sheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Tutup"
          accessibilityRole="button"
        />
        <View style={[styles.panel, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
          <View style={styles.grabber} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <AppText variant="subtitle">{title}</AppText>
              {subtitle ? (
                <AppText variant="caption" style={styles.subtitle}>
                  {subtitle}
                </AppText>
              ) : null}
            </View>
            <Button
              label="Tutup"
              variant="ghost"
              small
              fullWidth={false}
              onPress={onClose}
              accessibilityLabel="Tutup panel"
            />
          </View>
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
  },
  panel: {
    maxHeight: "90%",
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    gap: spacing.sm,
    ...cardShadow,
  },
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.border,
    marginBottom: spacing.xxs,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  headerText: { flex: 1, flexShrink: 1, gap: spacing.xxs },
  subtitle: { color: colors.text2 },
  body: { flexGrow: 0 },
  bodyContent: { gap: spacing.sm, paddingBottom: spacing.xxs },
  footer: { gap: spacing.xs },
});
