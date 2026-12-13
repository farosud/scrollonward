/**
 * Between the store's customer info and the app's own `SubscriptionState`
 * (src/domain/subscription.ts), in both directions. Pure.
 *
 * The app keeps the state, not the customer info: it is what is persisted, so
 * a cold start with no network still knows the plan.
 */
import { addDays, expire, planPeriodDays, type SubscriptionState } from '@/src/domain/subscription';
import type { PlanId } from '@/src/types';

import { planIdForProduct } from './prices';
import { ENTITLEMENT_ID, emptyCustomerInfo, type CustomerInfo, type EntitlementInfo } from './types';

/** A product id this build has no row for (the real store's naming may differ): read the plan from its name. */
export function planOfProduct(productIdentifier: string): PlanId {
  const known = planIdForProduct(productIdentifier);
  if (known) return known;
  const id = productIdentifier.toLowerCase();
  if (id.includes('winback')) return 'winback';
  return id.includes('month') ? 'monthly' : 'annual';
}

/**
 * What the app should now believe. An active "pro" entitlement is a trial or an
 * active plan; one that lapsed is `expired`; and when the store knows of none,
 * a plan the app still held is over (`previous` expires) and `none` stays `none`.
 */
export function subscriptionFromCustomerInfo(info: CustomerInfo, previous: SubscriptionState, now: number): SubscriptionState {
  const active = info.entitlements.active[ENTITLEMENT_ID];
  if (active && active.isActive) {
    const planId = planOfProduct(active.productIdentifier);
    const startedAt = active.latestPurchaseDate;
    if (active.periodType === 'trial' && active.expirationDate) return { status: 'trial', planId, startedAt, trialEndsAt: active.expirationDate };
    // No end date is a purchase that does not lapse: carried as a plan that renews a period from now.
    return { status: 'active', planId, startedAt, renewsAt: active.expirationDate ?? addDays(now, planPeriodDays(planId)) };
  }
  const lapsed = info.entitlements.all[ENTITLEMENT_ID];
  if (lapsed) return { status: 'expired', planId: planOfProduct(lapsed.productIdentifier), expiredAt: lapsed.expirationDate ?? new Date(now).toISOString() };
  return expire(previous, now);
}

/** The customer info a store would answer with for a subscription. Used by the mock store. */
export function customerInfoFromSubscription(
  state: SubscriptionState,
  productIdentifier: string,
  originalAppUserId: string,
  now: number,
): CustomerInfo {
  const info = emptyCustomerInfo(originalAppUserId, new Date(now).toISOString());
  if (state.status === 'none') return info;
  const entitlement: EntitlementInfo =
    state.status === 'trial'
      ? { identifier: ENTITLEMENT_ID, isActive: true, willRenew: true, periodType: 'trial', productIdentifier, latestPurchaseDate: state.startedAt, expirationDate: state.trialEndsAt }
      : state.status === 'active'
        ? { identifier: ENTITLEMENT_ID, isActive: true, willRenew: true, periodType: 'normal', productIdentifier, latestPurchaseDate: state.startedAt, expirationDate: state.renewsAt }
        : { identifier: ENTITLEMENT_ID, isActive: false, willRenew: false, periodType: 'normal', productIdentifier, latestPurchaseDate: state.expiredAt, expirationDate: state.expiredAt };
  info.entitlements.all[ENTITLEMENT_ID] = entitlement;
  if (entitlement.isActive) {
    info.entitlements.active[ENTITLEMENT_ID] = entitlement;
    info.activeSubscriptions.push(productIdentifier);
  }
  return info;
}

/** Whether customer info unlocks Plus. */
export function hasPlus(info: CustomerInfo): boolean {
  return info.entitlements.active[ENTITLEMENT_ID]?.isActive === true;
}
