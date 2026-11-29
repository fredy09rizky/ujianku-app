import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { colors, radius } from "../theme";

export function BrightnessSlider({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const clamped = Math.min(1, Math.max(0.05, value));

  const handleLayout = (event: LayoutChangeEvent): void => {
    setWidth(event.nativeEvent.layout.width);
  };

  const handlePosition = (x: number): void => {
    if (width <= 0) {
      return;
    }
    const ratio = Math.min(1, Math.max(0.05, x / width));
    onChange(ratio);
  };

  return (
    <View
      style={styles.track}
      onLayout={handleLayout}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(event) => handlePosition(event.nativeEvent.locationX)}
      onResponderMove={(event) => handlePosition(event.nativeEvent.locationX)}
      accessibilityRole="adjustable"
      accessibilityValue={{ min: 5, max: 100, now: Math.round(clamped * 100) }}
    >
      <View style={[styles.fill, { width: `${clamped * 100}%` }]} />
      <View style={[styles.thumb, { left: `${clamped * 100}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 28,
    justifyContent: "center",
  },
  fill: {
    position: "absolute",
    left: 0,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  thumb: {
    position: "absolute",
    width: 16,
    height: 16,
    marginLeft: -8,
    borderRadius: 8,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.white,
  },
});
