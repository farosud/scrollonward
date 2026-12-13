/** Which plan the user picked. `winback` is the softer annual offer after a closed paywall. */
export type PlanId = 'annual' | 'monthly' | 'winback';

export const PLAN_IDS: readonly PlanId[] = ['annual', 'monthly', 'winback'];

/**
 * Where the subscription stands. Dates are ISO strings. The store (RevenueCat
 * later) is the source of truth; this is the copy the app keeps between runs.
 */
export type SubscriptionState =
  | { status: 'none' }
  | { status: 'trial'; planId: PlanId; startedAt: string; trialEndsAt: string }
  | { status: 'active'; planId: PlanId; startedAt: string; renewsAt: string }
  | { status: 'expired'; planId: PlanId; expiredAt: string };

export type SubscriptionStatus = SubscriptionState['status'];

const DAY_MS = 86_400_000;

export const NO_SUBSCRIPTION: SubscriptionState = { status: 'none' };

function isDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

/** Whether something read from storage is a whole, well-formed state. */
export function isSubscriptionState(value: unknown): value is SubscriptionState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const s = value as Record<string, unknown>;
  if (s.status === 'none') return true;
  if (!PLAN_IDS.includes(s.planId as PlanId)) return false;
  if (s.status === 'trial') return isDate(s.startedAt) && isDate(s.trialEndsAt);
  if (s.status === 'active') return isDate(s.startedAt) && isDate(s.renewsAt);
  return s.status === 'expired' && isDate(s.expiredAt);
}

export function addDays(now: number, days: number): string {
  return new Date(now + days * DAY_MS).toISOString();
}

/** Days in one billing period of a plan. */
export function planPeriodDays(planId: PlanId): number {
  return planId === 'monthly' ? 30 : 365;
}

export function startTrial(planId: PlanId, trialDays: number, now: number): SubscriptionState {
  return {
    status: 'trial',
    planId,
    startedAt: new Date(now).toISOString(),
    trialEndsAt: addDays(now, trialDays),
  };
}

export function activate(planId: PlanId, now: number): SubscriptionState {
  return {
    status: 'active',
    planId,
    startedAt: new Date(now).toISOString(),
    renewsAt: addDays(now, planPeriodDays(planId)),
  };
}

/** The subscription ended: cancelled, refunded or a failed renewal. */
export function expire(state: SubscriptionState, now: number): SubscriptionState {
  if (state.status === 'none' || state.status === 'expired') return state;
  return { status: 'expired', planId: state.planId, expiredAt: new Date(now).toISOString() };
}

/**
 * Brings a stored state up to date with the clock, the way an auto renewing
 * store subscription behaves: a trial that ran out becomes active, and an
 * active plan rolls over to its next renewal date.
 */
export function resolveSubscription(state: SubscriptionState, now: number): SubscriptionState {
  if (state.status === 'trial') {
    const end = Date.parse(state.trialEndsAt);
    if (!Number.isFinite(end) || end > now) return state;
    return resolveSubscription(
      {
        status: 'active',
        planId: state.planId,
        startedAt: state.trialEndsAt,
        renewsAt: addDays(end, planPeriodDays(state.planId)),
      },
      now,
    );
  }
  if (state.status === 'active') {
    const renews = Date.parse(state.renewsAt);
    if (!Number.isFinite(renews) || renews > now) return state;
    const period = planPeriodDays(state.planId) * DAY_MS;
    const periods = Math.floor((now - renews) / period) + 1;
    return { ...state, renewsAt: new Date(renews + periods * period).toISOString() };
  }
  return state;
}

/** Trial and active both unlock Plus. */
export function isEntitled(state: SubscriptionState): boolean {
  return state.status === 'trial' || state.status === 'active';
}

/** The plan behind a state, if it ever had one. */
export function subscriptionPlan(state: SubscriptionState): PlanId | null {
  return state.status === 'none' ? null : state.planId;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 20, 2026", in the device's time zone. */
export function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
