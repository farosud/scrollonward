import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';

import { OnboardingFlow } from '@/src/components/onboarding/OnboardingFlow';
import { PaywallScreen } from '@/src/components/paywall/PaywallScreen';
import { Splash } from '@/src/components/Splash';
import { useApp } from '@/src/state/AppContext';
import { colors } from '@/src/theme/colors';

export default function Index() {
  const app = useApp();

  useEffect(() => {
    // If we hydrated into app phase from storage, stay there.
  }, []);

  if (!app.hydrated) {
    return <View style={{ flex: 1, backgroundColor: colors.ink }} />;
  }

  if (app.phase === 'app') {
    return <Redirect href="/(tabs)/feed" />;
  }

  if (app.phase === 'splash') {
    return <Splash />;
  }

  if (app.phase === 'onboarding') {
    return <OnboardingFlow />;
  }

  if (app.phase === 'paywall') {
    return <PaywallScreen mode="paywall" />;
  }

  if (app.phase === 'winback') {
    return <PaywallScreen mode="winback" />;
  }

  return <Splash />;
}
