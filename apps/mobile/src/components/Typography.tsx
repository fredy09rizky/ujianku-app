import type { TextProps } from "react-native";
import { StyleSheet, Text } from "react-native";
import { colors, fonts } from "../theme";

type Variant =
  | "title"
  | "subtitle"
  | "body"
  | "bodyStrong"
  | "small"
  | "smallStrong"
  | "label"
  | "caption"
  | "mono"
  | "monoLarge"
  | "button";

const styles = StyleSheet.create({
  base: { color: colors.text, fontFamily: fonts.regular },
  // Tight negative tracking on headings is the main "product UI" signal.
  title: { fontFamily: fonts.semibold, fontSize: 26, lineHeight: 32, letterSpacing: -0.7 },
  subtitle: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, letterSpacing: -0.3 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22, letterSpacing: -0.1 },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.text2 },
  smallStrong: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19 },
  label: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.7,
    textTransform: "uppercase",
    color: colors.text2,
  },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.text2 },
  mono: { fontFamily: fonts.mono, fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] },
  monoLarge: {
    fontFamily: fonts.mono,
    fontSize: 24,
    lineHeight: 30,
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.5,
  },
  button: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20, letterSpacing: -0.1 },
});

export function AppText({
  variant = "body",
  style,
  children,
  ...props
}: TextProps & { variant?: Variant }) {
  return (
    <Text {...props} style={[styles.base, styles[variant], style]}>
      {children}
    </Text>
  );
}
