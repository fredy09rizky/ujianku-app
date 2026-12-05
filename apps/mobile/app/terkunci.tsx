import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { ApiError, BACKUP_TOKEN_LENGTH, POPUP_COPY } from "@ujianku/shared";
import type { ClaimData, UnlockData } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { getDeviceFingerprint } from "../src/lib/device";
import { newClaimKeypair, openClaimEnvelope } from "../src/lib/envelope";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { Screen } from "../src/components/Screen";
import { TokenBoxes } from "../src/components/TokenBoxes";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

export default function LockedPage() {
  const router = useRouter();
  const params = useLocalSearchParams<{ sesi_id?: string }>();
  const token = useAuthStore((state) => state.token);
  // The locked session must survive an app restart: the exam store is in memory
  // only, so fall back to the route param and then to the profile cached by the
  // auth store. Without this the guard bounced the student back to /beranda
  // (found on device, 4 Dec 2026).
  const storeSesiId = useExamStore((state) => state.sesiId);
  const activeSession = useAuthStore((state) => state.sesiAktif);
  const sesiId = storeSesiId ?? params.sesi_id ?? activeSession?.sesi_id ?? null;
  const ujian = useExamStore((state) => state.ujian);
  const [chars, setChars] = useState<string[]>(() =>
    Array.from({ length: BACKUP_TOKEN_LENGTH }, () => ""),
  );
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // A backup token is single-use: if unlock succeeds but the following resume
  // request fails, retrying must NOT call unlock again (the token is consumed).
  const unlockedRef = useRef(false);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
      return;
    }
    if (!sesiId) {
      router.replace("/beranda");
    }
  }, [token, sesiId, router]);

  const complete = chars.every((char) => char.length === 1);

  const submit = async (): Promise<void> => {
    if (!token || !sesiId || !complete) {
      setError("Masukkan 8 karakter token cadangan.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const deviceFp = await getDeviceFingerprint();
      // Try resume first: after a successful unlock (or after an app restart while
      // the session is already running) the backup token is consumed, so calling
      // unlock again would return TOKEN_SUDAH_DIPAKAI. Only a session that is
      // really still locked needs the token.
      const resume = async (): Promise<void> => {
        const keypair = newClaimKeypair();
        try {
          const resumed = await apiRequest<ClaimData>("/app/exam/resume", {
            method: "POST",
            token,
            body: {
              sesi_id: sesiId,
              client_ecdh_pub: keypair.publicKey,
              device_fp: deviceFp,
            },
          });
          const link = openClaimEnvelope(resumed, keypair);
          useExamStore.getState().startClaim(resumed, link);
          useExamStore.getState().setStatus("BERJALAN");
          router.replace("/ujian");
        } finally {
          // PLAN 10.4 #2: key material must not outlive this attempt even when
          // the request throws.
          keypair.privateKey.fill(0);
        }
      };

      try {
        await resume();
        return;
      } catch (caught) {
        if (!(caught instanceof ApiError) || caught.code !== "TERKUNCI") {
          throw caught;
        }
      }

      const backupToken = chars.join("");
      const unlocked = await apiRequest<UnlockData>("/app/exam/unlock", {
        method: "POST",
        token,
        body: {
          sesi_id: sesiId,
          backup_token: backupToken,
          device_fp: deviceFp,
        },
      });
      unlockedRef.current = true;
      useExamStore.getState().applyUnlock(unlocked);
      await resume();
    } catch (caught) {
      if (
        caught instanceof ApiError &&
        (caught.code === "SESI_KEDALUARSA" || caught.code === "SESI_DIPAKAI_PERANGKAT_LAIN")
      ) {
        // client.ts already cleared the session and set the message; a local
        // logout() would erase it (audit #89).
        router.replace("/login");
        return;
      }
      if (caught instanceof ApiError && caught.code === "DI_LUAR_JADWAL") {
        setExpired(true);
        setError(caught.message);
        return;
      }
      setError(
        unlockedRef.current
          ? "Ujian sudah terbuka, tetapi form belum bisa dimuat. Periksa koneksi lalu tekan Lanjutkan Ujian sekali lagi."
          : describeError(caught),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Button
          label="Ke beranda"
          variant="ghost"
          small
          fullWidth={false}
          onPress={() => router.replace("/beranda")}
        />
      </View>
      <Card style={styles.card}>
        <View style={styles.iconWrap}>
          <AppText style={styles.icon}>!</AppText>
        </View>
        <AppText variant="title" style={styles.title}>
          {POPUP_COPY.locked.title}
        </AppText>
        <AppText variant="body" style={styles.body}>
          {POPUP_COPY.locked.body(activeSession?.max_exit_forced ?? 3)}
        </AppText>
        {ujian ? (
          <AppText variant="caption" style={styles.exam}>
            {ujian.judul} · {ujian.mapel}
          </AppText>
        ) : null}
        <View style={styles.boxes}>
          <TokenBoxes
            length={BACKUP_TOKEN_LENGTH}
            value={chars}
            onChange={setChars}
            autoFocus
            editable={!submitting && !expired}
          />
        </View>
        {error ? (
          <AppText variant="smallStrong" style={styles.error}>
            {error}
          </AppText>
        ) : null}
        {expired ? (
          <Button
            label="Lihat ringkasan ujian"
            onPress={() =>
              router.replace({
                pathname: "/selesai",
                params: {
                  status: "WAKTU_HABIS",
                  mode: "EXPIRED",
                  submitted: "0",
                },
              })
            }
          />
        ) : (
          <Button
            label={POPUP_COPY.locked.button}
            onPress={() => void submit()}
            disabled={!complete}
            loading={submitting}
          />
        )}
      </Card>
      <AppText variant="caption" style={styles.note}>
        Minta token cadangan hanya kepada pengawas di ruangan. Jangan menerima token dari siswa
        lain.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: "flex-start", marginBottom: spacing.sm },
  card: { gap: spacing.sm, alignItems: "stretch" },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.dangerBg,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  icon: { color: colors.danger, fontSize: 24, lineHeight: 28, fontFamily: "Inter_600SemiBold" },
  title: { textAlign: "center" },
  body: { color: colors.text2, textAlign: "center" },
  exam: { textAlign: "center" },
  boxes: { marginVertical: spacing.sm },
  error: { color: colors.danger, textAlign: "center" },
  note: { textAlign: "center", marginTop: spacing.lg },
});
