import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { colors, radius, touchTarget } from "../theme";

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

  const adjust = (direction: "increment" | "decrement"): void => {
    const step = 0.1;
    onChange(Math.min(1, Math.max(0.05, clamped + (direction === "increment" ? step : -step))));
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
      accessibilityLabel="Kecerahan layar"
      accessibilityValue={{ min: 5, max: 100, now: Math.round(clamped * 100) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "increment") {
          adjust("increment");
        } else if (event.nativeEvent.actionName === "decrement") {
          adjust("decrement");
        }
      }}
    >
      <View style={[styles.fill, { width: `${clamped * 100}%` }]} />
      <View style={[styles.thumb, { left: `${clamped * 100}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    // The touch target is accessible; the visible bar stays 4 px.
    height: touchTarget,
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
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 9,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.white,
  },
});
