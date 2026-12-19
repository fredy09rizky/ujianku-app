import { BackHandler, StyleSheet, View } from "react-native";
import { colors, spacing } from "../theme";
import { Banner } from "./Banner";
import { Button } from "./Button";
import { Card } from "./Card";
import { Logo } from "./Logo";
import { Screen } from "./Screen";
import { AppText } from "./Typography";

function closeApp(): void {
  try {
    BackHandler.exitApp();
  } catch {
    // Not available outside Android; the screen stays as a safe fallback.
  }
}

/**
 * Blocking screen shown when the Worker refuses this APK build with HTTP 426.
 * It replaces the whole navigation tree so no stale screen can keep working.
 */
export function UpdateRequiredScreen() {
  return (
    <Screen contentContainerStyle={styles.content}>
      <View style={styles.brand}>
        <Logo size={64} />
        <AppText variant="title" style={styles.title}>
          Perbarui aplikasi UjianKu
        </AppText>
        <AppText variant="small" style={styles.tagline}>
          APK di HP ini sudah terlalu lama dan tidak dapat dipakai lagi.
        </AppText>
      </View>

      <Card style={styles.card}>
        <Banner
          tone="warning"
          title="APK terlalu lama"
          message="Server menolak versi aplikasi ini. Kamu perlu memasang APK UjianKu yang terbaru sebelum bisa melanjutkan."
        />
        <View style={styles.steps}>
          <AppText variant="body">1. Minta APK UjianKu terbaru kepada pengawas.</AppText>
          <AppText variant="body">2. Pasang ulang APK terbaru di HP ini.</AppText>
          <AppText variant="body">3. Buka lagi aplikasi UjianKu, lalu masuk seperti biasa.</AppText>
        </View>
      </Card>

      <Button label="Tutup aplikasi" onPress={closeApp} />
      <AppText variant="caption" style={styles.note}>
        Aplikasi tidak dapat digunakan sampai APK diperbarui.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: "center", gap: spacing.lg, paddingVertical: spacing.lg },
  brand: { alignItems: "center", gap: spacing.sm },
  title: { textAlign: "center", letterSpacing: -0.7 },
  tagline: { textAlign: "center", maxWidth: 300 },
  card: { gap: spacing.sm },
  steps: { gap: spacing.xs },
  note: { textAlign: "center", color: colors.text2 },
});
