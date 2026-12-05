import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { ProfileData, RiwayatItem } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { Badge } from "../src/components/Badge";
import { Screen } from "../src/components/Screen";
import { formatWibLabel, finishModeLabel, sessionStatusLabel } from "../src/lib/format";
import { useAuthStore } from "../src/store/auth";

function toneFor(item: RiwayatItem): "success" | "warning" | "danger" | "primary" | "neutral" {
  if (item.status === "TERKUNCI") {
    return "danger";
  }
  if (item.status === "TERPUTUS") {
    return "warning";
  }
  if (item.status === "SELESAI") {
    return "success";
  }
  if (item.status === "WAKTU_HABIS") {
    return "primary";
  }
  return "neutral";
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metaRow}>
      <AppText variant="caption" style={styles.metaLabel}>
        {label}
      </AppText>
      <AppText variant="smallStrong" style={styles.metaValue}>
        {value}
      </AppText>
    </View>
  );
}

export default function RiwayatPage() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const load = useCallback(async () => {
    if (!token) {
      return;
    }
    try {
      const data = await apiRequest<ProfileData>("/app/profile", { token });
      if (!mountedRef.current) {
        return;
      }
      setProfile(data);
      setError(null);
    } catch (caught) {
      if (!mountedRef.current) {
        return;
      }
      setError(describeError(caught));
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
      return;
    }
    void load();
  }, [token, router, load]);

  const onRefresh = async (): Promise<void> => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          tintColor={colors.primary}
        />
      }
    >
      <View style={styles.header}>
        <Button
          label="Kembali"
          variant="ghost"
          small
          fullWidth={false}
          onPress={() => router.back()}
        />
      </View>
      <AppText variant="title">Riwayat Ujian</AppText>
      <AppText variant="small" style={styles.subtitle}>
        Ringkasan sesi ujian yang pernah kamu ikuti.
      </AppText>

      {error ? (
        <Card style={styles.errorCard}>
          <AppText variant="smallStrong" style={styles.errorText}>
            {error}
          </AppText>
          <Button label="Coba lagi" variant="secondary" onPress={() => void load()} />
        </Card>
      ) : null}

      {loading ? (
        <AppText variant="small">Memuat riwayat...</AppText>
      ) : error ? null : !profile || profile.riwayat.length === 0 ? (
        <Card style={styles.emptyCard}>
          <AppText variant="bodyStrong">Belum ada riwayat</AppText>
          <AppText variant="small" style={styles.emptyText}>
            Riwayat muncul setelah kamu memakai token dan memulai ujian.
          </AppText>
        </Card>
      ) : (
        <View style={styles.list}>
          {profile.riwayat.map((item) => (
            <Card key={item.sesi_id} style={styles.item}>
              <View style={styles.itemHeader}>
                <View style={styles.itemTitle}>
                  <AppText variant="bodyStrong">{item.ujian_judul}</AppText>
                  <AppText variant="small">{item.mapel}</AppText>
                </View>
                <Badge label={sessionStatusLabel(item.status)} tone={toneFor(item)} />
              </View>
              <View style={styles.metaList}>
                <MetaRow label="Mulai" value={formatWibLabel(item.started_at)} />
                <MetaRow
                  label="Selesai"
                  value={item.finished_at ? formatWibLabel(item.finished_at) : "Belum selesai"}
                />
                <MetaRow label="Mode" value={finishModeLabel(item.finish_mode)} />
                <MetaRow label="Keluar paksa" value={`${item.exit_forced_count} kali`} />
              </View>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: "flex-start", marginBottom: spacing.sm },
  subtitle: { marginTop: spacing.xs, marginBottom: spacing.lg, color: colors.text2 },
  errorCard: { gap: spacing.sm, borderColor: colors.dangerBorder, backgroundColor: colors.dangerBg },
  errorText: { color: colors.dangerText },
  emptyCard: { gap: spacing.xs },
  emptyText: { color: colors.text2 },
  list: { gap: spacing.sm },
  item: { gap: spacing.xs },
  itemHeader: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  // The title block yields to the status badge, which keeps its own width.
  itemTitle: { flex: 1, flexShrink: 1, gap: 2 },
  metaList: { gap: 2 },
  metaRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  metaLabel: { flex: 1, flexShrink: 1 },
  metaValue: { flex: 1.4, flexShrink: 1, textAlign: "right" },
});
