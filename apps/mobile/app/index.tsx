import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { APP_TAGLINE } from "@ujianku/shared";
import { APP_VERSION } from "../src/config";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Logo } from "../src/components/Logo";
import { useAuthStore } from "../src/store/auth";

export default function SplashPage() {
  const router = useRouter();
  const initialized = useAuthStore((state) => state.initialized);
  const token = useAuthStore((state) => state.token);
  const siswa = useAuthStore((state) => state.siswa);
  const message = useAuthStore((state) => state.message);

  useEffect(() => {
    if (!initialized) {
      return;
    }
    const timer = setTimeout(() => {
      if (token && siswa) {
        router.replace("/beranda");
      } else {
        router.replace("/login");
      }
    }, 750);
    return () => clearTimeout(timer);
  }, [initialized, token, siswa, router]);

  useEffect(() => {
    if (message) {
      router.replace("/login");
    }
  }, [message, router]);

  return (
    <View style={styles.container}>
      <View style={styles.center}>
        <Logo size={84} />
        <View style={styles.wordmarkWrap}>
          <AppText variant="title" style={styles.brand}>
            UjianKu
          </AppText>
          <AppText variant="small" style={styles.tagline}>
            {APP_TAGLINE}
          </AppText>
        </View>
      </View>
      <View style={styles.footer}>
        {!initialized ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} size="small" />
            <AppText variant="caption">Memuat akun...</AppText>
          </View>
        ) : (
          <AppText variant="caption">Versi {APP_VERSION}</AppText>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.lg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.lg },
  wordmarkWrap: { alignItems: "center", gap: spacing.xxs },
  brand: { letterSpacing: -1 },
  tagline: { textAlign: "center", maxWidth: 280, color: colors.text2 },
  footer: { alignItems: "center", paddingBottom: spacing.lg },
  loading: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
});
