/**
 * The registry wires purchases, selfie and analytics, and is the only place
 * that reads their env switches.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { noopAnalytics } from '../analytics/adapters';
import { hasPlus } from '../purchases/entitlement';
import { packageForPlan } from '../purchases/prices';
import { isPurchasesError } from '../purchases/types';
import { createDefaultServices, getServices, resetServices, setServices } from '../registry';
import { SelfieError, type SelfiePhoto } from '../selfie/types';

const ENV = ['EXPO_PUBLIC_PURCHASES_MOCK', 'EXPO_PUBLIC_SELFIE_MOCK', 'EXPO_PUBLIC_ANALYTICS'] as const;
const saved: Record<string, string | undefined> = {};
const globals = globalThis as unknown as { __DEV__: boolean };
const dev = globals.__DEV__;

const PHOTOS: SelfiePhoto[] = [1, 2].map((n) => ({ id: `p${n}`, source: 'camera', takenAt: '2026-12-13T12:00:00.000Z' }));

beforeEach(async () => {
  jest.useFakeTimers();
  for (const key of ENV) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  resetServices();
  await AsyncStorage.clear();
});

afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  globals.__DEV__ = dev;
  resetServices();
  jest.useRealTimers();
});

/** Lets the mock's own delay pass. */
async function settle<T>(promise: Promise<T>): Promise<{ value?: T; error?: unknown }> {
  const outcome = promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  await jest.advanceTimersByTimeAsync(10_000);
  return outcome;
}

describe('the registry’s purchases service', () => {
  it('is the mock store, with the keys the app uses: no imageGen, no subscriptions', () => {
    const services = getServices();
    expect(Object.keys(services).sort()).toEqual(['ai', 'analytics', 'backend', 'content', 'intent', 'places', 'purchases', 'selfie', 'unfurl']);
    expect(typeof services.purchases.getOfferings).toBe('function');
    expect(typeof services.purchases.resetForDemo).toBe('function');
  });

  it('sells and restores by default', async () => {
    const { purchases } = getServices();
    const pkg = packageForPlan(await purchases.getOfferings('US'), 'annual')!;
    const { value } = await settle(purchases.purchasePackage(pkg));
    expect(hasPlus(value!.customerInfo)).toBe(true);
    expect(hasPlus(await purchases.getCustomerInfo())).toBe(true);
  });

  it.each([
    ['cancel', 'cancelled'],
    ['error', 'network'],
  ])('EXPO_PUBLIC_PURCHASES_MOCK=%s makes every purchase end as %s', async (scenario, code) => {
    process.env.EXPO_PUBLIC_PURCHASES_MOCK = scenario;
    const { purchases } = createDefaultServices();
    const pkg = packageForPlan(await purchases.getOfferings('US'), 'annual')!;
    const { error } = await settle(purchases.purchasePackage(pkg));
    expect(isPurchasesError(error) && error.code).toBe(code);
    expect(hasPlus(await purchases.getCustomerInfo())).toBe(false);
  });

  it('EXPO_PUBLIC_PURCHASES_MOCK=restorable gives "Restore purchases" something to find', async () => {
    process.env.EXPO_PUBLIC_PURCHASES_MOCK = 'restorable';
    const { purchases } = createDefaultServices();
    expect(hasPlus(await purchases.getCustomerInfo())).toBe(false);
    const { value } = await settle(purchases.restorePurchases());
    expect(hasPlus(value!)).toBe(true);
  });

  it('an unknown value is the default scenario', async () => {
    process.env.EXPO_PUBLIC_PURCHASES_MOCK = 'free-for-all';
    const { purchases } = createDefaultServices();
    const { value } = await settle(purchases.purchasePackage(packageForPlan(await purchases.getOfferings('AR'), 'monthly')!));
    expect(hasPlus(value!.customerInfo)).toBe(true);
  });
});

describe('the registry’s selfie service', () => {
  it('makes pictures by default', async () => {
    const { value } = await settle(getServices().selfie.generateFutureYou({ photos: PHOTOS, goalIds: ['tango'], attempt: 1 }));
    expect(value!.results.map((r) => r.goalId)).toEqual(['tango']);
  });

  it('EXPO_PUBLIC_SELFIE_MOCK=no_face finds no face', async () => {
    process.env.EXPO_PUBLIC_SELFIE_MOCK = 'no_face';
    const { error } = await settle(createDefaultServices().selfie.generateFutureYou({ photos: PHOTOS, goalIds: ['tango'], attempt: 1 }));
    expect(error).toBeInstanceOf(SelfieError);
    expect((error as SelfieError).code).toBe('no_face');
  });

  it('EXPO_PUBLIC_SELFIE_MOCK=flaky fails once, then works', async () => {
    process.env.EXPO_PUBLIC_SELFIE_MOCK = 'flaky';
    const { selfie } = createDefaultServices();
    const first = await settle(selfie.generateFutureYou({ photos: PHOTOS, goalIds: ['tango'], attempt: 1 }));
    expect((first.error as SelfieError).code).toBe('network');
    const second = await settle(selfie.generateFutureYou({ photos: PHOTOS, goalIds: ['tango'], attempt: 2 }));
    expect(second.value!.results).toHaveLength(1);
  });

  it('EXPO_PUBLIC_SELFIE_MOCK=slow takes four times as long', async () => {
    process.env.EXPO_PUBLIC_SELFIE_MOCK = 'slow';
    let done = false;
    const pending = createDefaultServices()
      .selfie.generateFutureYou({ photos: PHOTOS, goalIds: ['tango'], attempt: 1 })
      .then(() => (done = true));
    await jest.advanceTimersByTimeAsync(5599);
    expect(done).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await pending;
    expect(done).toBe(true);
  });
});

describe('the registry’s analytics service', () => {
  it('is off when EXPO_PUBLIC_ANALYTICS=off, in any build', () => {
    process.env.EXPO_PUBLIC_ANALYTICS = 'off';
    globals.__DEV__ = true;
    expect(createDefaultServices().analytics).toBe(noopAnalytics);
  });

  it('by default sends nothing in a production build', () => {
    globals.__DEV__ = false;
    expect(createDefaultServices().analytics).toBe(noopAnalytics);
  });

  it('by default logs to the console in development, and only there', () => {
    globals.__DEV__ = true;
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const { analytics } = createDefaultServices();
    expect(analytics).not.toBe(noopAnalytics);
    analytics.capture('plan_selected', { plan: 'annual' });
    expect(log).toHaveBeenCalledWith('[analytics]', 'plan_selected', { plan: 'annual' });
    log.mockRestore();
  });

  it('EXPO_PUBLIC_ANALYTICS=console picks the console adapter, which still prints nothing outside __DEV__', () => {
    process.env.EXPO_PUBLIC_ANALYTICS = 'console';
    globals.__DEV__ = false;
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const { analytics } = createDefaultServices();
    expect(analytics).not.toBe(noopAnalytics);
    analytics.capture('plan_selected', { plan: 'annual' });
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('can be swapped, like every service', () => {
    setServices({ analytics: noopAnalytics });
    expect(getServices().analytics).toBe(noopAnalytics);
  });
});
