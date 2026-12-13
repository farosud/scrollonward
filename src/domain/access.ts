/**
 * Free vs Plus, in one place. "Free: board, drops and You might love. The plan
 * and the endless scroll need the trial." Explore and Profile are free too.
 * Screens ask `canUse` and never look at the subscription themselves.
 */
import { isEntitled, resolveSubscription, type SubscriptionState } from './subscription';

export type Feature = 'board' | 'drops' | 'suggestions' | 'explore' | 'profile' | 'feed' | 'plan';

/** What needs Plus (a trial counts). Everything else is free. */
export const PLUS_FEATURES: readonly Feature[] = ['feed', 'plan'];

export function needsPlus(feature: Feature): boolean {
  return PLUS_FEATURES.includes(feature);
}

/**
 * Whether the user can open a feature right now. The stored subscription is
 * brought up to date with the clock first, so a trial that ran out overnight
 * still counts as the paid period it rolled into.
 */
export function canUse(feature: Feature, subscription: SubscriptionState, now: number = Date.now()): boolean {
  if (!needsPlus(feature)) return true;
  return isEntitled(resolveSubscription(subscription, now));
}
