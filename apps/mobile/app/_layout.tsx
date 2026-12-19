import "react-native-get-random-values";
import { useEffect, useState } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { JetBrainsMono_400Regular } from "@expo-google-fonts/jetbrains-mono/400Regular";
import { colors } from "../src/theme";
import { ToastProvider } from "../src/components/Toast";
import { UpdateRequiredScreen } from "../src/components/UpdateRequiredScreen";
import { useAuthStore } from "../src/store/auth";
import { setSessionLostHandler, setUpdateRequiredHandler } from "../src/api/client";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    JetBrainsMono_400Regular,
  });
  const restore = useAuthStore((state) => state.restore);
  const [updateRequired, setUpdateRequired] = useState(false);

  useEffect(() => {
    setSessionLostHandler((code) => useAuthStore.getState().handleSessionLost(code));
    setUpdateRequiredHandler(() => setUpdateRequired(true));
    void restore();
    return () => {
      setSessionLostHandler(null);
      setUpdateRequiredHandler(null);
    };
  }, [restore]);

  // A failed font load must not leave the app on the splash forever. Rendering
  // with the platform fallback font is better than a blank screen students cannot
  // get past; the error is non-fatal.
  const ready = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {updateRequired ? (
        <UpdateRequiredScreen />
      ) : (
        <ToastProvider>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.bg },
              animation: "slide_from_right",
            }}
          >
            <Stack.Screen name="index" options={{ animation: "fade" }} />
            <Stack.Screen name="login" options={{ animation: "fade" }} />
            <Stack.Screen name="beranda" options={{ animation: "fade" }} />
            <Stack.Screen name="token" />
            <Stack.Screen name="preflight" />
            <Stack.Screen name="ujian" options={{ gestureEnabled: false, animation: "fade" }} />
            <Stack.Screen name="terkunci" options={{ gestureEnabled: false }} />
            <Stack.Screen name="selesai" options={{ gestureEnabled: false, animation: "fade" }} />
            <Stack.Screen name="riwayat" />
          </Stack>
        </ToastProvider>
      )}
    </SafeAreaProvider>
  );
}
