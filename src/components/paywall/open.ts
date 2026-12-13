/** Where the in-app paywall lives, and how a tab gets back from it. */
import type { PaywallSource } from './PaywallScreen';

export type PaywallOrigin = 'feed' | 'explore' | 'plan' | 'profile';

export const TAB_HREF = {
  feed: '/(tabs)/feed',
  explore: '/(tabs)/explore',
  plan: '/(tabs)/plan',
  profile: '/(tabs)/profile',
} as const;

/** The paywall, opened from a gate or from Profile: it remembers the tab to return to. */
export function paywallHref(source: Exclude<PaywallSource, 'onboarding'>, from: PaywallOrigin) {
  return { pathname: '/paywall', params: { source, from } } as const;
}

export function isPaywallOrigin(value: unknown): value is PaywallOrigin {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(TAB_HREF, value);
}
