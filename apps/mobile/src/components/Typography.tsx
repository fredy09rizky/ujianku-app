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
  title: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.5 },
  subtitle: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.text2 },
  smallStrong: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19 },
  label: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: colors.text2,
  },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.text3 },
  mono: { fontFamily: fonts.mono, fontSize: 15, lineHeight: 20 },
  monoLarge: { fontFamily: fonts.mono, fontSize: 20, lineHeight: 26, fontVariant: ["tabular-nums"] },
  button: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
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
