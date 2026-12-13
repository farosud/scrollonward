import { usePathname } from 'expo-router';
import { useEffect } from 'react';

import { screenName } from '@/src/services/analytics/sanitize';
import { trackScreen } from '@/src/services/analytics/track';

/**
 * Sends a `screen` event on every route change. The name comes from the
 * pathname alone, with anything that could be an id replaced: "/feed" is
 * "feed", "/" is "home". Renders nothing and reads no state, so it is the same
 * on the server and the client.
 */
export function ScreenTracker() {
  const pathname = usePathname();
  useEffect(() => {
    trackScreen(screenName(pathname));
  }, [pathname]);
  return null;
}
