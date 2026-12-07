import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const show = useCallback((message: string, tone: ToastTone = "info") => {
    counter.current += 1;
    const id = counter.current;
    setItems((current) => [...current.slice(-2), { id, message, tone }]);
    const timer = setTimeout(() => {
      timersRef.current.delete(timer);
      setItems((current) => current.filter((item) => item.id !== id));
    }, 3800);
    timersRef.current.add(timer);
  }, []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <View pointerEvents="none" style={styles.host}>
        {items.map((item) => (
          <View
            key={item.id}
            accessibilityLiveRegion={item.tone === "error" ? "assertive" : "polite"}
            style={[
              styles.toast,
              item.tone === "success" && styles.success,
              item.tone === "error" && styles.error,
            ]}
          >
            <View
              style={[
                styles.accent,
                item.tone === "success" && styles.accentSuccess,
                item.tone === "error" && styles.accentError,
              ]}
            />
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
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.text,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingRight: spacing.md,
    overflow: "hidden",
  },
  accent: { width: 3, alignSelf: "stretch", backgroundColor: colors.primary, marginRight: spacing.sm },
  accentSuccess: { backgroundColor: colors.white },
  accentError: { backgroundColor: colors.dangerStrongBorder },
  success: { backgroundColor: colors.successText },
  error: { backgroundColor: colors.dangerText },
  text: { flex: 1, color: colors.white },
});
