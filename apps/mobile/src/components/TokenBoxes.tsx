import { useRef, useState, type ComponentRef } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { TOKEN_ALPHABET } from "@ujianku/shared";
import { colors, fonts, radius, spacing } from "../theme";
import { AppText } from "./Typography";

export function TokenBoxes({
  length,
  value,
  onChange,
  autoFocus = false,
  editable = true,
}: {
  length: number;
  value: string[];
  onChange: (next: string[]) => void;
  autoFocus?: boolean;
  editable?: boolean;
}) {
  const refs = useRef<Array<ComponentRef<typeof TextInput> | null>>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const allowed = new RegExp(`^[${TOKEN_ALPHABET}]*$`);

  const updateAt = (index: number, raw: string): void => {
    const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!allowed.test(cleaned)) {
      return;
    }
    const next = Array.from({ length }, (_, position) => value[position] ?? "");
    if (cleaned.length === 0) {
      next[index] = "";
      onChange(next);
      return;
    }
    const chars = cleaned.split("");
    let cursor = index;
    for (const char of chars) {
      if (cursor >= length) {
        break;
      }
      next[cursor] = char;
      cursor += 1;
    }
    onChange(next);
    const focusIndex = Math.min(cursor, length - 1);
    refs.current[focusIndex]?.focus();
  };

  const handleKey = (index: number, key: string): void => {
    if (key !== "Backspace") {
      return;
    }
    if ((value[index] ?? "").length > 0) {
      return;
    }
    if (index === 0) {
      return;
    }
    const next = Array.from({ length }, (_, position) => value[position] ?? "");
    next[index - 1] = "";
    onChange(next);
    refs.current[index - 1]?.focus();
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        {Array.from({ length }).map((_, index) => {
          const filled = (value[index] ?? "").length > 0;
          const focused = focusedIndex === index;
          return (
            <TextInput
              key={index}
              ref={(element) => {
                refs.current[index] = element;
              }}
              value={value[index] ?? ""}
              onChangeText={(text) => updateAt(index, text)}
              onKeyPress={(event) => handleKey(index, event.nativeEvent.key)}
              onFocus={() => setFocusedIndex(index)}
              onBlur={() => setFocusedIndex((current) => (current === index ? null : current))}
              // Deliberately no maxLength: Android truncates a pasted 6/8-character
              // token to one character per box, making paste impossible.
              autoFocus={autoFocus && index === 0}
              editable={editable}
              keyboardType="default"
              autoCapitalize="characters"
              autoCorrect={false}
              selectionColor={colors.primary}
              style={[
                styles.box,
                filled && styles.boxFilled,
                focused && styles.boxFocused,
                !editable && styles.boxDisabled,
              ]}
              accessibilityLabel={`Karakter token ${index + 1} dari ${length}`}
            />
          );
        })}
      </View>
      <AppText variant="caption" style={styles.helper}>
        {value.join("").length}/{length} karakter
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs },
  row: { flexDirection: "row", gap: spacing.xs, justifyContent: "center" },
  box: {
    flex: 1,
    height: 56,
    maxWidth: 56,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    textAlign: "center",
    fontFamily: fonts.mono,
    fontSize: 24,
    color: colors.text,
    paddingVertical: 0,
  },
  boxFilled: { borderColor: colors.primaryBorder, backgroundColor: colors.primarySubtle },
  boxFocused: { borderColor: colors.primary },
  boxDisabled: { backgroundColor: colors.surface, color: colors.text3 },
  helper: { textAlign: "center", color: colors.text2 },
});
