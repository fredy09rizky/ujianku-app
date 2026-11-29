import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import { colors, fonts, radius } from "../theme";
import { AppText } from "./Typography";

export function LogoMark({ size = 72 }: { size?: number }) {
  const phoneWidth = size * 0.42;
  const phoneHeight = size * 0.6;
  const stroke = Math.max(2, size * 0.045);
  return (
    <LinearGradient
      colors={["#2563EB", "#1D4ED8"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: phoneWidth,
          height: phoneHeight,
          borderWidth: stroke,
          borderColor: colors.white,
          borderRadius: size * 0.1,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: size * 0.16,
            height: size * 0.16,
            borderRadius: size * 0.08,
            borderWidth: stroke,
            borderColor: colors.white,
            marginTop: -size * 0.02,
          }}
        />
        <View
          style={{
            width: stroke,
            height: size * 0.15,
            backgroundColor: colors.white,
            borderRadius: stroke,
            marginTop: -stroke,
          }}
        />
        <View
          style={{
            width: size * 0.12,
            height: stroke,
            backgroundColor: colors.white,
            borderRadius: stroke,
            marginLeft: size * 0.04,
            marginTop: size * 0.02,
          }}
        />
      </View>
      <View
        style={{
          position: "absolute",
          top: size * 0.15,
          left: size * 0.15,
          width: size * 0.05,
          height: size * 0.05,
          borderRadius: size * 0.025,
          backgroundColor: "#93C5FD",
        }}
      />
    </LinearGradient>
  );
}

export function Logo({
  size = 64,
  withWordmark = false,
  wordmarkSize,
}: {
  size?: number;
  withWordmark?: boolean;
  wordmarkSize?: number;
}) {
  const textSize = wordmarkSize ?? size * 0.5;
  if (!withWordmark) {
    return <LogoMark size={size} />;
  }
  return (
    <View style={styles.wordmarkRow}>
      <LogoMark size={size} />
      <AppText style={[styles.wordmark, { fontSize: textSize }]}>
        <AppText style={{ color: colors.text, fontFamily: fonts.semibold, fontSize: textSize }}>
          Ujian
        </AppText>
        <AppText style={{ color: colors.primary, fontFamily: fonts.semibold, fontSize: textSize }}>
          Ku
        </AppText>
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wordmarkRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  wordmark: {
    fontFamily: fonts.semibold,
    letterSpacing: -0.4,
    color: colors.text,
  },
  fullBleed: { borderRadius: radius.md },
});
