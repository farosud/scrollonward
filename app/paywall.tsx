import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { PaywallScreen } from '@/src/components/paywall/PaywallScreen';
import { TAB_HREF, isPaywallOrigin } from '@/src/components/paywall/open';
import { useApp } from '@/src/state/AppContext';

/**
 * The paywall inside the app, opened from a locked tab or from Profile.
 * Closing it goes back to the tab it was opened from, with no win-back (that
 * belongs to onboarding), and a purchase or a restore lands there too, unlocked.
 */
export default function PaywallRoute() {
  const app = useApp();
  const router = useRouter();
  const params = useLocalSearchParams<{ source?: string; from?: string }>();
  const source = params.source === 'profile' ? 'profile' : 'gate';
  const from = isPaywallOrigin(params.from) ? params.from : source === 'profile' ? 'profile' : 'feed';
  // Only on arrival: after a purchase here the "You're in" moment plays out before leaving.
  const [hadPlus] = useState(app.isPro);

  // Onboarding has its own paywall, at "/".
  if (app.phase !== 'app') return <Redirect href="/" />;
  if (hadPlus) return <Redirect href={TAB_HREF[from]} />;

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(TAB_HREF[from]);
  };

  return <PaywallScreen mode="paywall" source={source} onClose={back} onDone={back} />;
}
