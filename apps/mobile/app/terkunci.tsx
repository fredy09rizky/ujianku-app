import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { ApiError, BACKUP_TOKEN_LENGTH, POPUP_COPY } from "@ujianku/shared";
import type { ClaimData, UnlockData } from "@ujianku/shared";
import { apiRequest, describeError } from "../src/api/client";
import { getDeviceFingerprint } from "../src/lib/device";
import { newClaimKeypair, openClaimEnvelope, SecurityError } from "../src/lib/envelope";
import { getAttestationProof } from "../src/lib/integrity";
import { colors, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Banner } from "../src/components/Banner";
import { Button } from "../src/components/Button";
import { Card } from "../src/components/Card";
import { Screen } from "../src/components/Screen";
import { ScreenHeader } from "../src/components/ScreenHeader";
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
  const maxExitForced = useExamStore((state) => state.maxExitForced);
  const [chars, setChars] = useState<string[]>(() =>
    Array.from({ length: BACKUP_TOKEN_LENGTH }, () => ""),
  );
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // A backup token is single-use: if unlock succeeds but the following resume
  // request fails, retrying must NOT call unlock again (the token is consumed).
  const unlockedRef = useRef(false);
  // A backup token is single-use, so two taps must never send two requests.
  const submittingRef = useRef(false);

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
    if (!token || !sesiId || !complete || submittingRef.current) {
      return;
    }
    submittingRef.current = true;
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
          // A fresh challenge/proof is created for every attempt. While the
          // session is still TERKUNCI the server rejects before verifying the
          // attestation; after unlock this runs again with a new key and proof.
          const attestation = await getAttestationProof({
            token,
            purpose: "RESUME",
            subject: sesiId,
            clientPublicKey: keypair.publicKey,
            deviceFp,
          });
          const resumed = await apiRequest<ClaimData>("/app/exam/resume", {
            method: "POST",
            token,
            body: {
              sesi_id: sesiId,
              client_ecdh_pub: keypair.publicKey,
              device_fp: deviceFp,
              ...attestation,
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
      if (caught instanceof ApiError && caught.code === "SESI_UJIAN_TIDAK_DITEMUKAN") {
        // Do not clear the valid login session; only the exam session is gone.
        setError(caught.message);
        void useAuthStore.getState().refresh().catch(() => undefined);
        return;
      }
      if (caught instanceof ApiError && caught.code === "DI_LUAR_JADWAL") {
        setExpired(true);
        setError(caught.message);
        return;
      }
      if (
        caught instanceof ApiError &&
        (caught.code === "INTEGRITAS_PERANGKAT_GAGAL" ||
          caught.code === "INTEGRITAS_TIDAK_TERSEDIA")
      ) {
        // Show the integrity message even after a successful unlock; the next
        // tap retries resume without consuming another backup token.
        setError(caught.message);
        return;
      }
      setError(
        unlockedRef.current && !(caught instanceof SecurityError)
          ? "Ujian sudah terbuka, tetapi form belum bisa dimuat. Periksa koneksi lalu tekan Lanjutkan ujian sekali lagi."
          : describeError(caught),
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader title={POPUP_COPY.locked.title} onBack={() => router.replace("/beranda")} />

      <Card style={styles.card}>
        <View style={styles.iconWrap}>
          <AppText style={styles.icon}>!</AppText>
        </View>
        <AppText variant="body" style={styles.body}>
          {POPUP_COPY.locked.body(activeSession?.max_exit_forced ?? maxExitForced)}
        </AppText>
        {ujian ? (
          <AppText variant="caption" style={styles.exam}>
            {ujian.judul} · {ujian.mapel}
          </AppText>
        ) : null}
        <View style={styles.inputBlock}>
          <AppText variant="label">{POPUP_COPY.locked.inputLabel}</AppText>
          <TokenBoxes
            length={BACKUP_TOKEN_LENGTH}
            value={chars}
            onChange={setChars}
            autoFocus
            editable={!submitting && !expired}
          />
        </View>
        {error ? <Banner tone="danger" message={error} /> : null}
        {expired ? (
          <Button
            label="Lihat ringkasan ujian"
            onPress={() =>
              router.replace({
                pathname: "/selesai",
                params: {
                  status: "WAKTU_HABIS",
                  mode: "EXPIRED",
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
  card: { gap: spacing.sm },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.dangerBg,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  icon: { color: colors.danger, fontSize: 24, lineHeight: 28 },
  body: { color: colors.text2, textAlign: "center" },
  exam: { textAlign: "center" },
  inputBlock: { gap: spacing.xs, marginVertical: spacing.xxs },
  note: { textAlign: "center" },
});
