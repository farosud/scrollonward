/**
 * The subscription card on the real Profile screen: the plan and its dates
 * from the stored entitlement, prices from the store's offerings for the
 * region, the way to the paywall, restore, and manage.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';

import ProfileScreen from '@/app/(tabs)/profile';
import { formatDay } from '@/src/domain';
import { createMemoryAnalytics, type MemoryAnalytics } from '@/src/services/analytics/adapters';
import { createMockPurchases, type PurchasesScenario } from '@/src/services/purchases/mock';
import { resetServices, setServices } from '@/src/services/registry';
import { defaults, type Persisted } from '@/src/state/schema';
import { saveState } from '@/src/state/storage';
import { givePlus } from '@/src/testing/purchases';
import { fakeRouter } from '@/src/testing/router';
import { createHarness, storedState, type Harness } from '@/src/testing/screens';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('expo-router', () => jest.requireActual('@/src/testing/router').routerMock());
jest.mock('react-native-reanimated', () => jest.requireActual('@/src/testing/reanimated').reanimatedMock());
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args) }));

const NOW = Date.UTC(2026, 11, 13, 15, 0);
const DAY = 86_400_000;

let h: Harness;
let analytics: MemoryAnalytics;

function serve(scenario: PurchasesScenario = 'ok') {
  setServices({ analytics, purchases: createMockPurchases({ delayMs: 0, scenario }) });
}

const inApp = (over: Partial<Persisted> = {}): Persisted => ({ ...defaults, phase: 'app', city: 'Mendoza', goalIds: ['tango', 'run'], ...over });

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  fakeRouter.reset();
  analytics = createMemoryAnalytics();
  serve();
  h = createHarness();
});

afterEach(async () => {
  await h.unmount();
  resetServices();
  jest.useRealTimers();
});

describe('the subscription card in Profile', () => {
  it('on the free tier: what Plus costs here, and one way in', async () => {
    await saveState(inApp());
    await h.render(<ProfileScreen />);

    const screen = h.screen();
    expect(screen).toContain('FREE');
    expect(screen).toContain('Free board only');
    expect(screen).toContain('Your board, drops and suggestions stay free. Plus unlocks your plan and the endless scroll.');
    expect(screen).toContain('Annual $59.99 / year · Monthly $12.99 / month');
    expect(h.target('profile-see-plans').props.accessibilityLabel).toBe('See plans. Start 7-day free trial');
    expect(h.labels('button')).toContain('Restore purchases');
    expect(h.labels('button')).not.toContain('Manage subscription');

    await h.press('profile-see-plans');
    expect(fakeRouter.sent('push')).toEqual([{ pathname: '/paywall', params: { source: 'profile', from: 'profile' } }]);
  });

  it('shows the prices of the other region when it is picked', async () => {
    await saveState(inApp());
    await h.render(<ProfileScreen />);
    await h.press('Argentina prices');
    expect(h.screen()).toContain('Annual $29.99 / year · Monthly $5.99 / month');
    expect(h.screen()).not.toContain('$59.99');
  });

  it('in a trial: the plan, its price and the day the trial ends', async () => {
    const subscription = await givePlus({ now: NOW });
    await saveState(inApp({ subscription }));
    await h.render(<ProfileScreen />);

    const screen = h.screen();
    expect(screen).toContain('FREE TRIAL');
    expect(screen).toContain('Plus trial');
    expect(screen).toContain('Annual · $59.99 / year');
    expect(screen).toContain('Free trial ends Dec 20, 2026. Then $59.99 / year unless you cancel. We remind you 2 days before.');
    expect(h.find('profile-see-plans')).toBeNull();
    expect(screen).not.toContain('Monthly $12.99 / month');

    await h.press('Manage subscription');
    expect(h.screen()).toContain('Manage subscription opens the App Store in the real app');
  });

  it('on an active plan: the renewal date and price', async () => {
    // A monthly plan bought ten days ago: three days of trial, then paid.
    await givePlus({ plan: 'monthly', region: 'AR', now: NOW - 10 * DAY });
    await saveState(inApp({ region: 'AR' }));
    await h.render(<ProfileScreen />);
    await h.tick(300);

    const { subscription } = await storedState();
    if (subscription.status !== 'active') throw new Error(`Expected an active plan, got ${subscription.status}.`);
    expect(Date.parse(subscription.renewsAt)).toBe(NOW - 10 * DAY + 33 * DAY);

    const screen = h.screen();
    expect(screen).toContain('ACTIVE');
    expect(screen).toContain('Monthly · $5.99 / month');
    expect(screen).toContain(`Renews ${formatDay(subscription.renewsAt)} at $5.99 / month. Cancel any time.`);
    expect(screen).toContain('Renews Jan 5, 2027');
    expect(h.labels('button')).toEqual(expect.arrayContaining(['Manage subscription', 'Restore purchases']));
  });

  it('after a plan ended: says so plainly, and Plus is still on offer', async () => {
    await saveState(inApp({ subscription: { status: 'expired', planId: 'annual', expiredAt: new Date(NOW - DAY).toISOString() } }));
    await h.render(<ProfileScreen />);
    const screen = h.screen();
    expect(screen).toContain('ENDED');
    expect(screen).toContain('Your Plus plan has ended. Your board, drops and suggestions stay free, and Plus is here whenever you want it.');
    expect(h.find('profile-see-plans')).not.toBeNull();
  });

  it('"Restore purchases" with nothing to restore says so', async () => {
    await saveState(inApp());
    await h.render(<ProfileScreen />);
    await h.press('Restore purchases');
    expect(h.screen()).toContain('Nothing to restore on this account yet.');
    expect(h.screen()).toContain('Free board only');
    expect(analytics.propsOf('restore_completed')).toEqual([{ restored: false }]);
  });

  it('"Restore purchases" that finds a plan turns the card to that plan', async () => {
    serve('restorable');
    await saveState(inApp());
    await h.render(<ProfileScreen />);
    expect(h.screen()).toContain('Free board only');

    await h.press('Restore purchases');
    const screen = h.screen();
    expect(screen).toContain('Purchases restored. Plus is on.');
    expect(screen).toContain('ACTIVE');
    expect(screen).toContain('Annual · $59.99 / year');
    expect(h.find('profile-see-plans')).toBeNull();
    expect(analytics.events()).toEqual(['restore_started', 'restore_completed']);
    await h.tick(300);
    expect((await storedState()).subscription).toMatchObject({ status: 'active', planId: 'annual' });
  });

  it('a restore that cannot reach the store says so and changes nothing', async () => {
    const subscription = await givePlus({ now: NOW });
    setServices({
      purchases: {
        ...createMockPurchases({ delayMs: 0 }),
        restorePurchases: async () => {
          throw new Error('offline');
        },
      },
    });
    await saveState(inApp({ subscription }));
    await h.render(<ProfileScreen />);
    await h.press('Restore purchases');
    expect(h.screen()).toContain('Restore did not go through. Try again in a moment.');
    expect(h.screen()).toContain('FREE TRIAL');
  });
});
