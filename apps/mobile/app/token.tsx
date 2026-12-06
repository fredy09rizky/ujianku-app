import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { TOKEN_LENGTH } from "@ujianku/shared";
import { colors, radius, spacing } from "../src/theme";
import { AppText } from "../src/components/Typography";
import { Banner } from "../src/components/Banner";
import { Button } from "../src/components/Button";
import { EmptyState } from "../src/components/EmptyState";
import { ExamCard } from "../src/components/ExamCard";
import { Screen } from "../src/components/Screen";
import { ScreenHeader } from "../src/components/ScreenHeader";
import { SectionHeader } from "../src/components/SectionHeader";
import { Sheet } from "../src/components/Sheet";
import { TokenBoxes } from "../src/components/TokenBoxes";
import { extractTokenFromQr } from "../src/lib/tokenQr";
import { useAuthStore } from "../src/store/auth";
import { useExamStore } from "../src/store/exam";

export default function TokenPage() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);
  const ujian = useAuthStore((state) => state.ujian);
  const setPendingToken = useExamStore((state) => state.setPendingToken);
  const [chars, setChars] = useState<string[]>(() =>
    Array.from({ length: TOKEN_LENGTH }, () => ""),
  );
  const [error, setError] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraKey, setCameraKey] = useState(0);
  const [permission, requestPermission] = useCameraPermissions();
  const lastScanRef = useRef<{ data: string; at: number } | null>(null);

  useEffect(() => {
    if (!token) {
      router.replace("/login");
    }
  }, [token, router]);

  const value = useMemo(() => chars.join(""), [chars]);
  const complete = value.length === TOKEN_LENGTH && chars.every((char) => char.length === 1);
  const eligible = ujian.filter((exam) => exam.bisa_claim);

  const openScanner = (): void => {
    setScanError(null);
    setCameraError(null);
    lastScanRef.current = null;
    setScanOpen(true);
  };

  const closeScanner = (): void => {
    setScanOpen(false);
    setScanError(null);
    setCameraError(null);
    lastScanRef.current = null;
  };

  const handleBarcode = useCallback((result: BarcodeScanningResult): void => {
    const last = lastScanRef.current;
    if (last && last.data === result.data && Date.now() - last.at < 1500) {
      return;
    }
    lastScanRef.current = { data: result.data, at: Date.now() };
    const scanned = extractTokenFromQr(result.data);
    if (!scanned) {
      setScanError("QR bukan token UjianKu.");
      return;
    }
    setChars(Array.from(scanned));
    setError(null);
    setScanOpen(false);
  }, []);

  const submit = (): void => {
    if (!complete) {
      setError("Masukkan 6 karakter token ujian.");
      return;
    }
    setError(null);
    setPendingToken(value);
    router.push("/preflight");
  };

  const grantCamera = (): void => {
    void requestPermission();
  };

  const renderScanner = () => {
    if (cameraError) {
      return (
        <View style={styles.scannerFallback}>
          <Banner tone="warning" message="Kamera tidak bisa dipakai di HP ini." />
          <Button
            label="Coba lagi"
            variant="secondary"
            onPress={() => {
              setCameraError(null);
              setCameraKey((current) => current + 1);
            }}
          />
        </View>
      );
    }
    if (!permission) {
      return (
        <View style={styles.scannerFallback}>
          <AppText variant="small">Memeriksa izin kamera...</AppText>
        </View>
      );
    }
    if (!permission.granted) {
      return (
        <View style={styles.scannerFallback}>
          <Banner
            tone="warning"
            title="Izin kamera diperlukan"
            message="UjianKu butuh kamera untuk memindai QR di kartu token."
          />
          {permission.canAskAgain ? (
            <Button label="Izinkan kamera" onPress={grantCamera} />
          ) : (
            <AppText variant="small">
              Izin kamera ditolak. Aktifkan lewat Pengaturan HP.
            </AppText>
          )}
          <Button
            label="Buka Pengaturan"
            variant="secondary"
            onPress={() => void Linking.openSettings()}
          />
        </View>
      );
    }
    return (
      <View style={styles.scanner}>
        <View style={styles.cameraWrap}>
          <CameraView
            key={cameraKey}
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={handleBarcode}
            onMountError={(event) => setCameraError(event.message)}
          />
          <View pointerEvents="none" style={styles.frameOverlay}>
            <View style={styles.frame} />
          </View>
        </View>
        <AppText variant="small" style={styles.scanInstruction}>
          Arahkan kamera ke QR di kartu token.
        </AppText>
        {scanError ? <Banner tone="danger" message={scanError} /> : null}
      </View>
    );
  };

  return (
    <Screen>
      <ScreenHeader
        title="Token ujian"
        subtitle="Masukkan 6 karakter dari kartu tokenmu."
        onBack={() => router.back()}
      />

      <TokenBoxes length={TOKEN_LENGTH} value={chars} onChange={setChars} autoFocus />

      {error ? <Banner tone="danger" message={error} /> : null}

      <View style={styles.actions}>
        <Button label="Scan QR token" variant="secondary" onPress={openScanner} />
        <Button label="Periksa perangkat" onPress={submit} disabled={!complete} />
      </View>

      <View style={styles.section}>
        <SectionHeader title="Ujian siap dimulai" />
        {eligible.length === 0 ? (
          <EmptyState
            title="Belum ada ujian yang siap"
            message="Kamu tetap bisa memakai token yang diberikan pengawas."
          />
        ) : (
          <View style={styles.examList}>
            {eligible.map((exam) => (
              <ExamCard
                key={exam.id}
                exam={exam}
                badge={{ label: "Siap dimulai", tone: "success" }}
              />
            ))}
          </View>
        )}
      </View>

      <AppText variant="caption" style={styles.note}>
        Token terdiri dari 6 huruf/angka tanpa 0, O, 1, dan I. Jika token ditolak, minta bantuan
        pengawas.
      </AppText>

      <Sheet
        visible={scanOpen}
        title="Scan QR token"
        subtitle="QR berisi token ujianmu."
        onClose={closeScanner}
      >
        {scanOpen ? renderScanner() : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.xs },
  section: { gap: spacing.sm },
  examList: { gap: spacing.sm },
  note: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    textAlign: "center",
  },
  scanner: { gap: spacing.sm },
  cameraWrap: {
    height: 300,
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: colors.surface,
  },
  frameOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  frame: {
    width: 220,
    height: 220,
    borderWidth: 2,
    borderColor: colors.white,
    borderRadius: radius.md,
    backgroundColor: "transparent",
  },
  scanInstruction: { textAlign: "center", color: colors.text2 },
  scannerFallback: { gap: spacing.sm },
});
