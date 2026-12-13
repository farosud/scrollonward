import AsyncStorage from '@react-native-async-storage/async-storage';

import { subscriptionFromCustomerInfo, hasPlus, planOfProduct, customerInfoFromSubscription } from '../entitlement';
import { MOCK_PURCHASE_DELAY_MS, MOCK_STORE_KEY, createMockPurchases, parsePurchasesScenario, type MockStorage, type PurchasesScenario } from '../mock';
import { packageForPlan } from '../prices';
import { ENTITLEMENT_ID, PurchasesError, isPurchasesError, type CustomerInfo, type Package } from '../types';
import type { PlanId } from '@/src/types';

const DAY = 86_400_000;
const START = Date.parse('2026-12-13T12:00:00.000Z');

function memoryStorage(): MockStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => void data.set(key, value),
    removeItem: async (key) => void data.delete(key),
  };
}

/** A store on a clock the test moves, answering at once. */
function setup(scenario: PurchasesScenario = 'ok', storage = memoryStorage()) {
  const clock = { now: START };
  const store = createMockPurchases({ now: () => clock.now, delayMs: 0, scenario, storage });
  const pkg = async (plan: PlanId, region: 'US' | 'AR' = 'US'): Promise<Package> => packageForPlan(await store.getOfferings(region), plan)!;
  const state = (info: CustomerInfo) => subscriptionFromCustomerInfo(info, { status: 'none' }, clock.now);
  return { clock, store, storage, pkg, state };
}

async function failure(promise: Promise<unknown>): Promise<PurchasesError> {
  try {
    await promise;
  } catch (error) {
    if (isPurchasesError(error)) return error;
    throw error;
  }
  throw new Error('Expected the call to fail.');
}

describe('the mock store', () => {
  it('starts with nothing owned', async () => {
    const { store } = setup();
    const info = await store.getCustomerInfo();
    expect(info.entitlements).toEqual({ active: {}, all: {} });
    expect(info.activeSubscriptions).toEqual([]);
    expect(hasPlus(info)).toBe(false);
  });

  it('lists the offerings of the storefront it is asked for', async () => {
    const { store } = setup();
    expect((await store.getOfferings('US')).current?.annual?.product.priceString).toBe('$59.99');
    expect((await store.getOfferings('AR')).current?.annual?.product.priceString).toBe('$29.99');
  });

  it('starts a 7-day trial for the annual plan', async () => {
    const { store, pkg, state } = setup();
    const { customerInfo } = await store.purchasePackage(await pkg('annual'));
    const pro = customerInfo.entitlements.active[ENTITLEMENT_ID];
    expect(pro).toMatchObject({ isActive: true, willRenew: true, periodType: 'trial', productIdentifier: 'so_plus_annual' });
    expect(pro.expirationDate).toBe(new Date(START + 7 * DAY).toISOString());
    expect(customerInfo.activeSubscriptions).toEqual(['so_plus_annual']);
    expect(state(customerInfo)).toEqual({
      status: 'trial',
      planId: 'annual',
      startedAt: new Date(START).toISOString(),
      trialEndsAt: new Date(START + 7 * DAY).toISOString(),
    });
  });

  it('starts a 3-day trial for the monthly plan', async () => {
    const { store, pkg, state } = setup();
    const { customerInfo } = await store.purchasePackage(await pkg('monthly'));
    expect(state(customerInfo)).toMatchObject({ status: 'trial', planId: 'monthly', trialEndsAt: new Date(START + 3 * DAY).toISOString() });
  });

  it('sells the win-back as its own product', async () => {
    const { store, pkg, state } = setup();
    const { customerInfo } = await store.purchasePackage(await pkg('winback', 'AR'));
    expect(customerInfo.activeSubscriptions).toEqual(['so_plus_annual_winback']);
    expect(state(customerInfo)).toMatchObject({ status: 'trial', planId: 'winback' });
  });

  it('starts a paid period straight away for a product with no trial', async () => {
    const { store, pkg, state } = setup();
    const annual = await pkg('annual');
    const { customerInfo } = await store.purchasePackage({ ...annual, product: { ...annual.product, introPrice: null } });
    expect(state(customerInfo)).toMatchObject({ status: 'active', planId: 'annual', renewsAt: new Date(START + 365 * DAY).toISOString() });
  });

  it('turns the trial into a paid plan when the clock passes its end', async () => {
    const { store, clock, pkg, state } = setup();
    await store.purchasePackage(await pkg('monthly'));

    clock.now = START + 2 * DAY;
    expect(state(await store.getCustomerInfo()).status).toBe('trial');

    clock.now = START + 3 * DAY + 1000;
    const info = await store.getCustomerInfo();
    expect(info.entitlements.active[ENTITLEMENT_ID].periodType).toBe('normal');
    expect(state(info)).toEqual({
      status: 'active',
      planId: 'monthly',
      startedAt: new Date(START + 3 * DAY).toISOString(),
      renewsAt: new Date(START + 33 * DAY).toISOString(),
    });
  });

  it('rolls a paid plan over to its next renewal, and never lapses on its own', async () => {
    const { store, clock, pkg, state } = setup();
    await store.purchasePackage(await pkg('monthly'));

    clock.now = START + 100 * DAY;
    const info = await store.getCustomerInfo();
    expect(hasPlus(info)).toBe(true);
    // 3 days of trial, then 30-day periods: the fourth one ends on day 123.
    expect(state(info)).toMatchObject({ status: 'active', renewsAt: new Date(START + 123 * DAY).toISOString() });
  });

  it('refuses to sell the same plan twice, and says what the account holds', async () => {
    const { store, pkg, storage } = setup();
    const annual = await pkg('annual');
    await store.purchasePackage(annual);
    const before = storage.data.get(MOCK_STORE_KEY);

    const error = await failure(store.purchasePackage(annual));
    expect(error.code).toBe('already_purchased');
    expect(error.userCancelled).toBe(false);
    expect(hasPlus(error.customerInfo!)).toBe(true);
    // Nothing was bought again: the trial still began at the first purchase.
    expect(storage.data.get(MOCK_STORE_KEY)).toBe(before);
  });

  it('lets a subscriber move to another plan', async () => {
    const { store, pkg, state } = setup();
    await store.purchasePackage(await pkg('monthly'));
    const { customerInfo } = await store.purchasePackage(await pkg('annual'));
    expect(customerInfo.activeSubscriptions).toEqual(['so_plus_annual']);
    expect(state(customerInfo)).toMatchObject({ status: 'trial', planId: 'annual' });
  });

  it('restores nothing on an account that never bought', async () => {
    const { store, storage } = setup();
    const info = await store.restorePurchases();
    expect(hasPlus(info)).toBe(false);
    expect(info.entitlements.all).toEqual({});
    expect(storage.data.has(MOCK_STORE_KEY)).toBe(false);
  });

  it('restores a purchase made earlier', async () => {
    const { store, pkg, state } = setup();
    const { customerInfo } = await store.purchasePackage(await pkg('annual'));
    const restored = await store.restorePurchases();
    expect(state(restored)).toEqual(state(customerInfo));
  });

  it('keeps the purchase across restarts of the app', async () => {
    const first = setup();
    await first.store.purchasePackage(await first.pkg('annual'));

    const second = setup('ok', first.storage);
    const info = await second.store.getCustomerInfo();
    expect(second.state(info)).toMatchObject({ status: 'trial', planId: 'annual', trialEndsAt: new Date(START + 7 * DAY).toISOString() });
  });

  it('keeps it in AsyncStorage by default, under its own key', async () => {
    await AsyncStorage.clear();
    const store = createMockPurchases({ delayMs: 0, now: () => START });
    await store.purchasePackage(packageForPlan(await store.getOfferings('US'), 'annual')!);
    const raw = JSON.parse((await AsyncStorage.getItem(MOCK_STORE_KEY))!);
    expect(raw).toMatchObject({ version: 1, synced: true, owned: { productIdentifier: 'so_plus_annual', state: { status: 'trial' } } });

    expect(hasPlus(await createMockPurchases({ delayMs: 0, now: () => START }).getCustomerInfo())).toBe(true);
    await AsyncStorage.clear();
  });

  it('forgets everything on a demo reset', async () => {
    const { store, pkg, storage } = setup();
    await store.purchasePackage(await pkg('annual'));
    await store.resetForDemo?.();
    expect(storage.data.has(MOCK_STORE_KEY)).toBe(false);
    expect(hasPlus(await store.getCustomerInfo())).toBe(false);
  });

  it('treats an unreadable record as an empty account', async () => {
    for (const junk of ['{not json', '"text"', 'null', JSON.stringify({ version: 9, owned: {} }), JSON.stringify({ version: 1, owned: { productIdentifier: 'so_plus_annual', state: { status: 'trial' } }, synced: true })]) {
      const storage = memoryStorage();
      storage.data.set(MOCK_STORE_KEY, junk);
      const { store } = setup('ok', storage);
      expect(hasPlus(await store.getCustomerInfo())).toBe(false);
    }
  });

  it('answers offline: reading the customer info never waits and never fails', async () => {
    const broken: MockStorage = {
      getItem: async () => {
        throw new Error('disk');
      },
      setItem: async () => {
        throw new Error('disk');
      },
      removeItem: async () => {
        throw new Error('disk');
      },
    };
    const store = createMockPurchases({ storage: broken, delayMs: 0, now: () => START });
    expect(hasPlus(await store.getCustomerInfo())).toBe(false);
    await expect(store.resetForDemo?.()).resolves.toBeUndefined();
    // A purchase that cannot be saved is a store problem, not a silent success.
    const error = await failure(store.purchasePackage(packageForPlan(await store.getOfferings('US'), 'annual')!));
    expect(error.code).toBe('store_problem');
  });
});

describe('scenarios', () => {
  it('reads the scenario name, and falls back to ok', () => {
    expect(parsePurchasesScenario('restorable')).toBe('restorable');
    expect(parsePurchasesScenario(' Cancel ')).toBe('cancel');
    expect(parsePurchasesScenario('error')).toBe('error');
    expect(parsePurchasesScenario('ok')).toBe('ok');
    expect(parsePurchasesScenario(undefined)).toBe('ok');
    expect(parsePurchasesScenario('free-money')).toBe('ok');
  });

  it('cancel: every purchase ends as a closed store sheet, and nothing is bought', async () => {
    const { store, pkg, storage } = setup('cancel');
    const error = await failure(store.purchasePackage(await pkg('annual')));
    expect(error).toBeInstanceOf(PurchasesError);
    expect(error.code).toBe('cancelled');
    expect(error.userCancelled).toBe(true);
    expect(storage.data.has(MOCK_STORE_KEY)).toBe(false);
    expect(hasPlus(await store.getCustomerInfo())).toBe(false);
  });

  it('error: every purchase fails with a network error, and nothing is bought', async () => {
    const { store, pkg } = setup('error');
    const error = await failure(store.purchasePackage(await pkg('monthly')));
    expect(error.code).toBe('network');
    expect(error.userCancelled).toBe(false);
    expect(hasPlus(await store.getCustomerInfo())).toBe(false);
  });

  it('restorable: the account owns a plan this install only sees after a restore', async () => {
    const { store, state, storage } = setup('restorable');
    expect(hasPlus(await store.getCustomerInfo())).toBe(false);

    const restored = await store.restorePurchases();
    expect(state(restored)).toMatchObject({ status: 'active', planId: 'annual', startedAt: new Date(START - 30 * DAY).toISOString() });
    expect(hasPlus(await store.getCustomerInfo())).toBe(true);

    // And it stays restored on the next start.
    const again = setup('restorable', storage);
    expect(hasPlus(await again.store.getCustomerInfo())).toBe(true);
  });

  it('restorable: buying the plan the account already has picks it up instead of charging again', async () => {
    const { store, pkg } = setup('restorable');
    const error = await failure(store.purchasePackage(await pkg('annual')));
    expect(error.code).toBe('already_purchased');
    expect(hasPlus(error.customerInfo!)).toBe(true);
    expect(hasPlus(await store.getCustomerInfo())).toBe(true);
  });
});

describe('delays', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('takes about a second to buy and 0.6 of that to restore', async () => {
    expect(MOCK_PURCHASE_DELAY_MS).toBe(1000);
    const storage = memoryStorage();
    const store = createMockPurchases({ storage, now: () => START });
    const pkg = packageForPlan(await store.getOfferings('US'), 'annual')!;

    let bought = false;
    const purchase = store.purchasePackage(pkg).then(() => (bought = true));
    await jest.advanceTimersByTimeAsync(999);
    expect(bought).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await purchase;
    expect(bought).toBe(true);

    let restored = false;
    const restore = store.restorePurchases().then(() => (restored = true));
    await jest.advanceTimersByTimeAsync(599);
    expect(restored).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await restore;
    expect(restored).toBe(true);
  });

  it('answers without a timer when the delay is 0', async () => {
    const store = createMockPurchases({ storage: memoryStorage(), delayMs: 0, now: () => START });
    await store.purchasePackage(packageForPlan(await store.getOfferings('US'), 'annual')!);
    await store.restorePurchases();
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('customer info and the app state', () => {
  const trial = { status: 'trial', planId: 'annual', startedAt: new Date(START).toISOString(), trialEndsAt: new Date(START + 7 * DAY).toISOString() } as const;

  it('round trips a trial and an active plan', () => {
    const active = { status: 'active', planId: 'monthly', startedAt: new Date(START).toISOString(), renewsAt: new Date(START + 30 * DAY).toISOString() } as const;
    expect(subscriptionFromCustomerInfo(customerInfoFromSubscription(trial, 'so_plus_annual', 'u', START), { status: 'none' }, START)).toEqual(trial);
    expect(subscriptionFromCustomerInfo(customerInfoFromSubscription(active, 'so_plus_monthly', 'u', START), { status: 'none' }, START)).toEqual(active);
  });

  it('reads a lapsed entitlement as expired', () => {
    const lapsed = customerInfoFromSubscription({ status: 'expired', planId: 'annual', expiredAt: new Date(START - DAY).toISOString() }, 'so_plus_annual', 'u', START);
    expect(hasPlus(lapsed)).toBe(false);
    expect(lapsed.activeSubscriptions).toEqual([]);
    expect(subscriptionFromCustomerInfo(lapsed, trial, START)).toEqual({ status: 'expired', planId: 'annual', expiredAt: new Date(START - DAY).toISOString() });
  });

  it('ends a plan the store knows nothing about, and leaves "none" alone', () => {
    const empty = customerInfoFromSubscription({ status: 'none' }, 'x', 'u', START);
    expect(subscriptionFromCustomerInfo(empty, { status: 'none' }, START)).toEqual({ status: 'none' });
    expect(subscriptionFromCustomerInfo(empty, trial, START)).toEqual({ status: 'expired', planId: 'annual', expiredAt: new Date(START).toISOString() });
  });

  it('carries an entitlement with no end date as a plan that renews a period from now', () => {
    const info = customerInfoFromSubscription(trial, 'so_plus_annual', 'u', START);
    const pro = info.entitlements.active[ENTITLEMENT_ID];
    info.entitlements.active[ENTITLEMENT_ID] = { ...pro, periodType: 'normal', expirationDate: null };
    expect(subscriptionFromCustomerInfo(info, { status: 'none' }, START)).toMatchObject({ status: 'active', renewsAt: new Date(START + 365 * DAY).toISOString() });
  });

  it('reads the plan from a product id this build has no row for', () => {
    expect(planOfProduct('so_plus_monthly')).toBe('monthly');
    expect(planOfProduct('com.scrollonward.plus.monthly')).toBe('monthly');
    expect(planOfProduct('com.scrollonward.plus.yearly')).toBe('annual');
    expect(planOfProduct('plus_winback_2027')).toBe('winback');
  });
});
