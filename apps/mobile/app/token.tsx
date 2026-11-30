import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { TOKEN_LENGTH } from "@ujianku/shared";
import { colors, spacing } from "../src/theme";
import { formatWibLabel } from "../src/lib/format";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { Badge } from "../src/components/Badge";
import { Screen } from "../src/components/Screen";
import { TokenBoxes } from "../src/components/TokenBoxes";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

export default function TokenPage() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const ujian = useAuthStore((state) => state.ujian);
  const setPendingToken = useExamStore((state) => state.setPendingToken);
  const [chars, setChars] = useState<string[]>(() => Array.from({ length: TOKEN_LENGTH }, () => ""));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
    }
  }, [token, router]);

  const value = useMemo(() => chars.join(""), [chars]);
  const complete = value.length === TOKEN_LENGTH && chars.every((char) => char.length === 1);
  const eligible = ujian.filter((exam) => exam.bisa_claim);

  const submit = (): void => {
    if (!complete) {
      setError("Masukkan 6 karakter token ujian.");
      return;
    }
    setError(null);
    setPendingToken(value);
    router.push("/preflight");
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Button
          label="Kembali"
          variant="ghost"
          small
          fullWidth={false}
          onPress={() => router.back()}
        />
      </View>
      <AppText variant="title">Masukkan Token Ujian</AppText>
      <AppText variant="small" style={styles.subtitle}>
        Token ada di kartu yang dibagikan pengawas. Setiap siswa punya token sendiri.
      </AppText>

      <View style={styles.boxes}>
        <TokenBoxes length={TOKEN_LENGTH} value={chars} onChange={setChars} autoFocus />
      </View>
      {error ? (
        <AppText variant="smallStrong" style={styles.error}>
          {error}
        </AppText>
      ) : null}

      <Button label="Mulai pemeriksaan perangkat" onPress={submit} disabled={!complete} />

      <View style={styles.infoSection}>
        <AppText variant="subtitle">Ujian yang siap dimulai</AppText>
        {eligible.length === 0 ? (
          <Card style={styles.emptyCard}>
            <AppText variant="small" style={styles.emptyText}>
              Belum ada ujian yang siap dimulai untuk kelasmu. Kamu tetap bisa memasukkan token
              yang diberikan pengawas.
            </AppText>
          </Card>
        ) : (
          <View style={styles.examList}>
            {eligible.map((exam) => (
              <Card key={exam.id} style={styles.examCard}>
                <View style={styles.examRow}>
                  <View style={styles.examText}>
                    <AppText variant="bodyStrong">{exam.judul}</AppText>
                    <AppText variant="small">{exam.mapel}</AppText>
                  </View>
                  <Badge label="Siap" tone="success" />
                </View>
                <AppText variant="caption">
                  {formatWibLabel(exam.window_start)} – {formatWibLabel(exam.window_end)} ·{" "}
                  {exam.durasi_menit} menit
                </AppText>
              </Card>
            ))}
          </View>
        )}
      </View>

      <View style={styles.note}>
        <AppText variant="caption" style={styles.noteText}>
          Token terdiri dari huruf dan angka tanpa 0, O, 1, dan I. Jika token ditolak, periksa
          kembali kartu tokenmu atau minta bantuan pengawas.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: "flex-start", marginBottom: spacing.sm },
  subtitle: { marginTop: spacing.xs, marginBottom: spacing.lg, color: colors.text2 },
  boxes: { marginBottom: spacing.md },
  error: { color: colors.danger, marginBottom: spacing.sm },
  infoSection: { marginTop: spacing.xl, gap: spacing.sm },
  emptyCard: { borderStyle: "dashed" },
  emptyText: { color: colors.text2 },
  examList: { gap: spacing.sm },
  examCard: { gap: spacing.xs },
  examRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  // Exam titles can be long; let the text block shrink and wrap while the
  // "Siap" badge keeps its intrinsic width.
  examText: { flex: 1, flexShrink: 1, gap: 2 },
  note: {
    marginTop: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  noteText: { textAlign: "center" },
});
