import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";
import { colors, radius, spacing } from "../theme";
import { AppText } from "./Typography";

type ToastTone = "info" | "success" | "error";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const ToastContext = createContext<{ show: (message: string, tone?: ToastTone) => void } | null>(
  null,
);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const show = useCallback((message: string, tone: ToastTone = "info") => {
    counter.current += 1;
    const id = counter.current;
    setItems((current) => [...current.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, 3800);
  }, []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <View pointerEvents="none" style={styles.host}>
        {items.map((item) => (
          <View
            key={item.id}
            style={[
              styles.toast,
              item.tone === "success" && styles.success,
              item.tone === "error" && styles.error,
            ]}
          >
            <AppText variant="smallStrong" style={styles.text}>
              {item.message}
            </AppText>
          </View>
        ))}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): { show: (message: string, tone?: ToastTone) => void } {
  const value = useContext(ToastContext);
  if (!value) {
    throw new Error("useToast harus dipakai di dalam ToastProvider");
  }
  return value;
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    bottom: spacing.xl,
    gap: spacing.xs,
    zIndex: 60,
  },
  toast: {
    backgroundColor: colors.text,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  success: { backgroundColor: "#14532D" },
  error: { backgroundColor: "#7F1D1D" },
  text: { color: colors.white },
});
