import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { ProfileData, RiwayatItem } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Banner } from "../src/components/Banner";
import { Badge } from "../src/components/Badge";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { EmptyState } from "../src/components/EmptyState";
import { Screen } from "../src/components/Screen";
import { ScreenHeader } from "../src/components/ScreenHeader";
import {
  formatWibLabel,
  finishModeLabel,
  sessionStatusLabel,
  sessionStatusTone,
} from "../src/lib/format";
import { useAuthStore } from "../src/store/auth";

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

function RiwayatCard({ item }: { item: RiwayatItem }) {
  return (
    <Card style={styles.item}>
      <View style={styles.itemHeader}>
        <View style={styles.itemTitle}>
          <AppText variant="bodyStrong">{item.ujian_judul}</AppText>
          <AppText variant="small">{item.mapel}</AppText>
        </View>
        <Badge label={sessionStatusLabel(item.status)} tone={sessionStatusTone(item.status)} dot />
      </View>
      <View style={styles.metaList}>
        <MetaRow label="Mulai" value={formatWibLabel(item.started_at)} />
        <MetaRow
          label="Selesai"
          value={item.finished_at ? formatWibLabel(item.finished_at) : "Belum selesai"}
        />
        <MetaRow label="Batas waktu" value={formatWibLabel(item.ends_at)} />
        <MetaRow label="Mode" value={finishModeLabel(item.finish_mode)} />
        <MetaRow label="Keluar paksa" value={`${item.exit_forced_count} kali`} />
      </View>
    </Card>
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
          colors={[colors.primary]}
        />
      }
    >
      <ScreenHeader
        title="Riwayat ujian"
        subtitle="Sesi ujian yang pernah kamu ikuti."
        onBack={() => router.back()}
      />

      {error ? (
        <Banner
          tone="danger"
          message={error}
          action={
            <Button
              label="Coba lagi"
              variant="secondary"
              small
              fullWidth={false}
              onPress={() => void load()}
            />
          }
        />
      ) : null}

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} size="small" />
          <AppText variant="small">Memuat riwayat...</AppText>
        </View>
      ) : error ? null : !profile || profile.riwayat.length === 0 ? (
        <EmptyState
          title="Belum ada riwayat"
          message="Riwayat muncul setelah kamu memakai token dan memulai ujian."
        />
      ) : (
        <View style={styles.list}>
          {profile.riwayat.map((item) => (
            <RiwayatCard key={item.sesi_id} item={item} />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingVertical: spacing.xl,
  },
  list: { gap: spacing.sm },
  item: { gap: spacing.xs },
  itemHeader: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  // The title block yields to the status badge, which keeps its own width.
  itemTitle: { flex: 1, flexShrink: 1, gap: 1 },
  metaList: { gap: 2 },
  metaRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  metaLabel: { flex: 1, flexShrink: 1 },
  metaValue: { flex: 1.4, flexShrink: 1, textAlign: "right" },
});
