import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Field, Input } from "../src/components/Field";
import { Logo } from "../src/components/Logo";
import { Screen } from "../src/components/Screen";
import { Banner } from "../src/components/Banner";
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

  const alert = message ?? error;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Screen contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Logo size={44} withWordmark wordmarkSize={19} />
          <View style={styles.heading}>
            <AppText variant="title">Masuk</AppText>
            <AppText variant="small" style={styles.subtitle}>
              Gunakan akun ujian dari sekolah.
            </AppText>
          </View>
        </View>

        <View style={styles.form}>
          {alert ? (
            <Banner tone="danger" message={alert} />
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
            Lupa akun atau password? Hubungi pengawas.
          </AppText>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingVertical: spacing.xl,
    justifyContent: "center",
    gap: spacing.xl,
  },
  header: { gap: spacing.lg },
  heading: { gap: spacing.xxs },
  subtitle: { color: colors.text2 },
  form: { gap: spacing.md },
  info: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  infoText: { textAlign: "center" },
});
