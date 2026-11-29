import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { APP_TAGLINE } from "@ujianku/shared";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Field, Input } from "../src/components/Field";
import { Logo } from "../src/components/Logo";
import { useAuthStore } from "../src/store/auth";
import { describeError } from "../src/api/client";

export default function LoginPage() {
  const router = useRouter();
  const login = useAuthStore((state) => state.login);
  const token = useAuthStore((state) => state.token);
  const siswa = useAuthStore((state) => state.siswa);
  const message = useAuthStore((state) => state.message);
  const clearMessage = useAuthStore((state) => state.clearMessage);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (token && siswa) {
      router.replace("/beranda");
    }
  }, [token, siswa, router]);

  const submit = async (): Promise<void> => {
    setError(null);
    clearMessage();
    if (!username.trim() || !password) {
      setError("Username dan password wajib diisi.");
      return;
    }
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      router.replace("/beranda");
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Logo size={56} withWordmark />
            <AppText variant="title" style={styles.title}>
              Masuk ke UjianKu
            </AppText>
            <AppText variant="small" style={styles.tagline}>
              {APP_TAGLINE}
            </AppText>
          </View>

          <View style={styles.form}>
            {message || error ? (
              <View style={styles.alert}>
                <AppText variant="smallStrong" style={styles.alertText}>
                  {message ?? error}
                </AppText>
              </View>
            ) : null}
            <Field label="Username">
              <Input
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                editable={!submitting}
                returnKeyType="next"
              />
            </Field>
            <Field label="Password">
              <Input
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="current-password"
                editable={!submitting}
                returnKeyType="done"
                onSubmitEditing={() => void submit()}
              />
            </Field>
            <Button label="Masuk" onPress={() => void submit()} loading={submitting} />
          </View>

          <View style={styles.info}>
            <AppText variant="caption" style={styles.infoText}>
              Gunakan akun ujian dari sekolah. Token ujian dibagikan pengawas saat ulangan
              dimulai.
            </AppText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    justifyContent: "center",
    gap: spacing.xl,
  },
  header: { alignItems: "center", gap: spacing.sm },
  title: { marginTop: spacing.sm, textAlign: "center" },
  tagline: { textAlign: "center", color: colors.text2 },
  form: { gap: spacing.md },
  alert: {
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: colors.dangerBg,
    borderRadius: 8,
    padding: spacing.sm,
  },
  alertText: { color: "#991B1B" },
  info: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  infoText: { textAlign: "center" },
});
