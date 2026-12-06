import type { ReactNode } from "react";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { cardShadow, colors, radius, spacing } from "../theme";
import { AppText } from "./Typography";
import { Button } from "./Button";

export interface PopupButton {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost" | "subtle";
  disabled?: boolean;
  loading?: boolean;
}

export function Popup({
  visible,
  title,
  body,
  buttons,
  children,
}: {
  visible: boolean;
  title: string;
  body?: string;
  buttons?: PopupButton[];
  children?: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => undefined}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <AppText variant="subtitle" style={styles.title}>
            {title}
          </AppText>
          {body ? (
            <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.bodyContent}>
              <AppText variant="body" style={styles.body}>
                {body}
              </AppText>
            </ScrollView>
          ) : null}
          {children}
          {buttons && buttons.length > 0 ? (
            <View style={styles.actions}>
              {buttons.map((button, index) => (
                <Button
                  key={`${button.label}-${index}`}
                  label={button.label}
                  onPress={button.onPress}
                  variant={
                    button.variant ?? (index === buttons.length - 1 ? "primary" : "secondary")
                  }
                  disabled={button.disabled}
                  loading={button.loading}
                />
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
    ...cardShadow,
  },
  title: { textAlign: "left" },
  bodyScroll: { maxHeight: 320 },
  bodyContent: { paddingBottom: 4 },
  body: { color: colors.text2 },
  actions: { gap: spacing.xs, marginTop: spacing.xs },
});
