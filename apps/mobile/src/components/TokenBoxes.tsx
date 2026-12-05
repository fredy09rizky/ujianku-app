import { useRef, type ComponentRef } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { TOKEN_ALPHABET } from "@ujianku/shared";
import { colors, fonts, radius } from "../theme";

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
    <View style={styles.row}>
      {Array.from({ length }).map((_, index) => (
        <TextInput
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          value={value[index] ?? ""}
          onChangeText={(text) => updateAt(index, text)}
          onKeyPress={(event) => handleKey(index, event.nativeEvent.key)}
          // Deliberately no maxLength: Android truncates a pasted 6/8-character
          // token to one character per box, making paste impossible.
          autoFocus={autoFocus && index === 0}
          editable={editable}
          keyboardType="default"
          autoCapitalize="characters"
          autoCorrect={false}
          selectionColor={colors.primary}
          style={[styles.box, (value[index] ?? "").length > 0 && styles.boxFilled]}
          accessibilityLabel={`Karakter token ${index + 1}`}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8, justifyContent: "center" },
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
    fontSize: 22,
    color: colors.text,
    paddingVertical: 0,
  },
  boxFilled: { borderColor: colors.primary, backgroundColor: colors.primarySubtle },
});
