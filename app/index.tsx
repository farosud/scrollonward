import React from 'react';
import { Redirect } from 'expo-router';

import { OnboardingFlow } from '@/src/components/onboarding/OnboardingFlow';
import { PaywallScreen } from '@/src/components/paywall/PaywallScreen';
import { Splash } from '@/src/components/Splash';
import { useApp } from '@/src/state/AppContext';

export default function Index() {
  // The root layout only mounts screens once the stored state has loaded,
  // so `phase` here is the saved one: finished users go to the feed, others resume.
  const app = useApp();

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
    return <PaywallScreen mode="paywall" source="onboarding" />;
  }

  // Closing the onboarding paywall shows the softer offer once.
  if (app.phase === 'winback') {
    return <PaywallScreen mode="winback" source="onboarding" />;
  }

  return <Splash />;
}
