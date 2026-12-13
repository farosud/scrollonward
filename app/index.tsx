import React from 'react';
import { Redirect } from 'expo-router';

import { OnboardingFlow } from '@/src/components/onboarding/OnboardingFlow';
import { PaywallScreen } from '@/src/components/paywall/PaywallScreen';
import { TAB_HREF } from '@/src/components/paywall/open';
import { Splash } from '@/src/components/Splash';
import { useApp } from '@/src/state/AppContext';

export default function Index() {
  // The root layout only mounts screens once the stored state has loaded,
  // so `phase` here is the saved one: finished users go into the app, others resume.
  const app = useApp();

  if (app.phase === 'app') {
    // The feed needs Plus. Without it the app opens on the board, which is free and lives in Profile.
    return <Redirect href={app.can('feed') ? TAB_HREF.feed : TAB_HREF.profile} />;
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
