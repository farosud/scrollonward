import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  Newsreader_500Medium,
  Newsreader_500Medium_Italic,
} from '@expo-google-fonts/newsreader';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { ScreenTracker } from '@/src/components/ScreenTracker';
import { SplashView } from '@/src/components/Splash';
import { AppProvider, HydrationGate } from '@/src/state/AppContext';
import { colors } from '@/src/theme/colors';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Newsreader_500Medium,
    Newsreader_500Medium_Italic,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;

  return (
    <AppProvider>
      <StatusBar style="dark" />
      {/* Analytics: one `screen` per route change. Stateless, so it may sit above the gate. */}
      <ScreenTracker />
      {/* No screen mounts, and so none reads stored state, until it has loaded. */}
      <HydrationGate fallback={<SplashView />}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: 'fade',
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="(tabs)" />
          {/* The paywall opened from a locked tab or from Profile. Onboarding's own is part of "index". */}
          <Stack.Screen name="paywall" />
        </Stack>
      </HydrationGate>
    </AppProvider>
  );
}
