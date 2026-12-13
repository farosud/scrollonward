/**
 * Plus, for tests of screens that need it. The app asks the store on every
 * start and the store's answer wins, so the store has to hold the plan too.
 * This buys one in the mock store (under its real storage key, which
 * `jest.setup.js` keeps in memory), with no delay and no timer. A saved state
 * that says "trial" with nothing in the store is what a build older than the
 * store left behind: the mock store takes it in (`adoptForDemo`).
 */
import type { SubscriptionState } from '@/src/domain/subscription';
import { subscriptionFromCustomerInfo } from '@/src/services/purchases/entitlement';
import { createMockPurchases } from '@/src/services/purchases/mock';
import { packageForPlan } from '@/src/services/purchases/prices';
import type { PlanId, Region } from '@/src/types';

/**
 * Leaves the mock store holding a purchase of `plan`, and returns the state the
 * app would store for it (a free trial, as every plan has one today): put it in
 * the saved state so the first render is already unlocked.
 */
export async function givePlus(options: { plan?: PlanId; region?: Region; now?: number } = {}): Promise<SubscriptionState> {
  const now = options.now ?? Date.now();
  const store = createMockPurchases({ delayMs: 0, now: () => now });
  const pkg = packageForPlan(await store.getOfferings(options.region ?? 'US'), options.plan ?? 'annual');
  if (!pkg) throw new Error('The mock store does not sell that plan.');
  const { customerInfo } = await store.purchasePackage(pkg);
  return subscriptionFromCustomerInfo(customerInfo, { status: 'none' }, now);
}
