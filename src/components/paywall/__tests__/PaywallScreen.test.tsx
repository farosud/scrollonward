/**
 * The paywall on the real screens, over the mock store: prices per region,
 * a purchase that starts the trial and is stored, a cancelled sheet that shows
 * nothing, a failure with a way to try again, restore, the one win-back after
 * a closed onboarding paywall, and the paywall opened from inside the app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { Text } from 'react-native';

import FeedScreen from '@/app/(tabs)/feed';
import ProfileScreen from '@/app/(tabs)/profile';
import Index from '@/app/index';
import PaywallRoute from '@/app/paywall';
import { createMemoryAnalytics, type MemoryAnalytics } from '@/src/services/analytics/adapters';
import { resetFirstTimes } from '@/src/services/analytics/track';
import { hasPlus } from '@/src/services/purchases/entitlement';
import { MOCK_STORE_KEY, createMockPurchases, type PurchasesScenario } from '@/src/services/purchases/mock';
import { offeringsFor } from '@/src/services/purchases/prices';
import { resetServices, setServices } from '@/src/services/registry';
import { useApp } from '@/src/state/AppContext';
import { defaults, type Persisted } from '@/src/state/schema';
import { STORAGE_KEY, saveState } from '@/src/state/storage';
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
let fetchSpy: jest.SpyInstance;

/** The mock store with the delays of the real one: a second to buy, 0.6 s to restore. */
function serve(scenario: PurchasesScenario = 'ok') {
  setServices({ analytics, purchases: createMockPurchases({ scenario }) });
}

const atPaywall = (over: Partial<Persisted> = {}): Persisted => ({ ...defaults, phase: 'paywall', onboardingStep: 'trial', goalIds: ['tango', 'run'], ...over });
const inApp = (over: Partial<Persisted> = {}): Persisted => atPaywall({ phase: 'app', ...over });
/** The plan cards, as a screen reader says them. */
const plans = () => h.labels('radio').filter((l) => / plan, /.test(l));
const captured = (prefix: string) => analytics.events().filter((e) => e.startsWith(prefix));

/** Taps the button, then "Confirm" on the pretend store sheet, and waits for the store to answer. */
async function buy() {
  await h.press('paywall-cta');
  expect(h.screen()).toContain('DEMO PURCHASE, NO CHARGE');
  await h.press('paywall-confirm');
  expect(h.screen()).toContain('Processing...');
  await h.tick(1000);
}

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  fakeRouter.reset();
  resetFirstTimes();
  analytics = createMemoryAnalytics();
  serve();
  fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new Error('no network in tests');
  });
  h = createHarness();
});

afterEach(async () => {
  await h.unmount();
  resetServices();
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
  jest.useRealTimers();
});

describe('plans and prices', () => {
  it('shows the US plans from the store, annual first and picked', async () => {
    await saveState(atPaywall());
    await h.render(<Index />);

    expect(plans()).toEqual([
      'Annual plan, $59.99 / year. About $5 a month. 7 days free. Best value · Save 61%.',
      'Monthly plan, $12.99 / month. 3-day trial. Cancel any time.',
    ]);
    const screen = h.screen();
    expect(screen).toContain('Start 7-day free trial');
    expect(screen).toContain('7 days free, then $59.99 / year. Cancel anytime.');
    expect(screen).toContain('HOW YOUR 7-DAY FREE TRIAL WORKS');
    expect(screen).toContain('No payment due now');
    expect(screen).toContain('Restore purchases');
    expect(analytics.propsOf('paywall_shown')).toEqual([{ mode: 'paywall', source: 'onboarding', region: 'US' }]);
  });

  it('shows the Argentina prices when the region changes', async () => {
    await saveState(atPaywall());
    await h.render(<Index />);
    await h.press('region-AR');

    expect(plans()).toEqual([
      'Annual plan, $29.99 / year. Argentina storefront (USD). 7 days free. Best value · Save 58%.',
      'Monthly plan, $5.99 / month. 3-day trial. Cancel any time.',
    ]);
    expect(h.screen()).toContain('7 days free, then $29.99 / year. Cancel anytime.');
    expect(h.screen()).not.toContain('$59.99');

    await h.press('region-US');
    expect(plans()[0]).toContain('$59.99 / year');
  });

  it('follows the plan that is picked: the button and the terms are that plan’s', async () => {
    await saveState(atPaywall());
    await h.render(<Index />);
    await h.press(plans()[1]);

    expect(h.target('paywall-cta').props.accessibilityLabel).toBe('Subscribe monthly. 3 days free, then $12.99 / month. Cancel anytime.');
    expect(h.screen()).toContain('HOW YOUR 3-DAY FREE TRIAL WORKS');
    expect(analytics.propsOf('plan_selected')).toEqual([{ plan: 'monthly' }]);

    await h.press('paywall-cta');
    expect(h.screen()).toContain('ScrollOnward Plus, Monthly');
    expect(h.screen()).toContain('3 days free, then $12.99 / month');
  });

  it('says so when the plans do not load, and loads them on "Try again"', async () => {
    let fail = true;
    setServices({
      purchases: {
        ...createMockPurchases(),
        getOfferings: async (region) => {
          if (fail) throw new Error('offline');
          return offeringsFor(region);
        },
      },
    });
    await saveState(atPaywall());
    await h.render(<Index />);
    expect(h.screen()).toContain('The plans did not load.');
    expect(h.find('paywall-cta')).toBeNull();

    fail = false;
    await h.press('Try loading the plans again');
    expect(plans()).toHaveLength(2);
    expect(h.find('paywall-cta')).not.toBeNull();
  });
});

describe('a purchase', () => {
  it('starts the trial, stores it, counts it and goes into the app', async () => {
    await saveState(atPaywall());
    await h.render(<Index />);
    await buy();

    expect(h.screen()).toContain("You're in, Emi");
    expect(h.screen()).toContain('Your scroll is ready.');
    // The success moment plays out before the app opens.
    expect(fakeRouter.sent('redirect')).toEqual([]);
    await h.tick(1000);
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/feed']);

    await h.tick(300);
    const stored = await storedState();
    expect(stored.phase).toBe('app');
    const sub = stored.subscription;
    if (sub.status !== 'trial') throw new Error(`Expected a trial, got ${sub.status}.`);
    expect(sub.planId).toBe('annual');
    expect(Date.parse(sub.startedAt)).toBeGreaterThanOrEqual(NOW);
    expect(Date.parse(sub.startedAt)).toBeLessThan(NOW + 5000);
    expect(Date.parse(sub.trialEndsAt) - Date.parse(sub.startedAt)).toBe(7 * DAY);
    // The store holds it too, so it survives a restart.
    expect(hasPlus(await createMockPurchases({ delayMs: 0 }).getCustomerInfo())).toBe(true);

    expect(analytics.propsOf('trial_started')).toEqual([{ plan: 'annual', trial_days: 7, region: 'US', price: 59.99 }]);
    expect(analytics.propsOf('purchase_completed')).toEqual([{ plan: 'annual', region: 'US', price: 59.99, currency: 'USD' }]);
    expect(analytics.events()).toEqual(['paywall_shown', 'trial_started', 'purchase_completed']);
  });

  it('is still there after the app restarts', async () => {
    await saveState(atPaywall());
    await h.render(<Index />);
    await buy();
    await h.tick(1400);

    await h.restart();
    fakeRouter.reset();
    await h.render(<FeedScreen />);
    expect(h.exists('plus-gate-feed')).toBe(false);
    expect((await storedState()).subscription.status).toBe('trial');
  });

  it('buys at the price of the region on screen', async () => {
    await saveState(atPaywall({ region: 'AR' }));
    await h.render(<Index />);
    await h.press(plans()[1]);
    await buy();
    expect(analytics.propsOf('trial_started')).toEqual([{ plan: 'monthly', trial_days: 3, region: 'AR', price: 5.99 }]);
    expect(analytics.propsOf('purchase_completed')).toEqual([{ plan: 'monthly', region: 'AR', price: 5.99, currency: 'USD' }]);
    await h.tick(1400);
    expect((await storedState()).subscription).toMatchObject({ status: 'trial', planId: 'monthly' });
  });

  it('a closed store sheet shows nothing and changes nothing', async () => {
    serve('cancel');
    await saveState(atPaywall());
    await h.render(<Index />);
    await buy();

    const screen = h.screen();
    expect(screen).not.toMatch(/did not go through|Processing|You're in|DEMO PURCHASE/);
    expect(screen).toContain('Start 7-day free trial');
    expect(analytics.propsOf('purchase_cancelled')).toEqual([{ plan: 'annual' }]);
    expect(captured('purchase_')).toEqual(['purchase_cancelled']);
    expect(analytics.events()).not.toContain('trial_started');

    await h.tick(1400);
    expect(fakeRouter.sent('redirect')).toEqual([]);
    const stored = await storedState();
    expect(stored.phase).toBe('paywall');
    expect(stored.subscription).toEqual({ status: 'none' });
  });

  it('"Cancel" on the confirm sheet goes back to the plans without asking the store', async () => {
    await saveState(atPaywall());
    await h.render(<Index />);
    await h.press('paywall-cta');
    await h.press('Cancel purchase');

    expect(h.screen()).not.toContain('DEMO PURCHASE');
    expect(analytics.propsOf('purchase_cancelled')).toEqual([{ plan: 'annual' }]);
    await h.tick(1400);
    expect(await AsyncStorage.getItem(MOCK_STORE_KEY)).toBeNull();
  });

  it('a failure says nothing was charged, and "Try again" gets through', async () => {
    serve('error');
    await saveState(atPaywall());
    await h.render(<Index />);
    await buy();

    expect(h.screen()).toContain('That did not go through');
    expect(h.screen()).toContain('The store did not answer. Nothing was charged.');
    expect(analytics.propsOf('purchase_failed')).toEqual([{ plan: 'annual', code: 'network' }]);
    expect((await storedState()).subscription).toEqual({ status: 'none' });

    // Still failing: the same calm message, once more.
    await h.press('paywall-retry');
    expect(h.screen()).toContain('Processing...');
    await h.tick(1000);
    expect(h.screen()).toContain('The store did not answer. Nothing was charged.');
    expect(analytics.propsOf('purchase_failed')).toHaveLength(2);

    // The store is back.
    serve('ok');
    await h.press('paywall-retry');
    await h.tick(1000);
    expect(h.screen()).toContain("You're in, Emi");
    await h.tick(1300);
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/feed']);
    expect((await storedState()).subscription).toMatchObject({ status: 'trial', planId: 'annual' });
    expect(captured('purchase_')).toEqual(['purchase_failed', 'purchase_failed', 'purchase_completed']);
  });

  it('"Not now" after a failure closes the message and leaves the paywall as it was', async () => {
    serve('error');
    await saveState(atPaywall());
    await h.render(<Index />);
    await buy();
    await h.press('Not now');
    expect(h.screen()).not.toContain('That did not go through');
    expect(h.screen()).toContain('Start 7-day free trial');
    expect((await storedState()).phase).toBe('paywall');
  });

  it('a plan the account already owns lets them in instead of charging again', async () => {
    serve('restorable');
    await saveState(atPaywall());
    await h.render(<Index />);
    await buy();

    expect(h.screen()).toContain("You're in, Emi");
    await h.tick(1300);
    expect((await storedState()).subscription).toMatchObject({ status: 'active', planId: 'annual' });
    // Nothing was bought, so no trial and no purchase is counted.
    expect(analytics.events()).not.toContain('trial_started');
    expect(analytics.events()).not.toContain('purchase_completed');
    expect(analytics.propsOf('purchase_failed')).toEqual([{ plan: 'annual', code: 'already_purchased' }]);
  });
});

describe('restore purchases', () => {
  it('with nothing to restore says so and stays on the paywall', async () => {
    await saveState(atPaywall());
    await h.render(<Index />);
    await h.press('Restore purchases');
    expect(h.screen()).toContain('Restoring...');
    await h.tick(600);

    expect(h.screen()).toContain('Nothing to restore on this account yet.');
    expect(h.screen()).toContain('Start 7-day free trial');
    expect(captured('restore_')).toEqual(['restore_started', 'restore_completed']);
    expect(analytics.propsOf('restore_completed')).toEqual([{ restored: false }]);
    await h.tick(300);
    expect((await storedState()).phase).toBe('paywall');
  });

  it('that finds a plan turns Plus on and goes into the app', async () => {
    serve('restorable');
    await saveState(atPaywall());
    await h.render(<Index />);
    await h.press('Restore purchases');
    await h.tick(900);

    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/feed']);
    await h.tick(300);
    const stored = await storedState();
    expect(stored.phase).toBe('app');
    expect(stored.subscription).toMatchObject({ status: 'active', planId: 'annual' });
    expect(analytics.propsOf('restore_completed')).toEqual([{ restored: true }]);
  });

  it('brings back a purchase made before a reinstall', async () => {
    // Bought on this account; then the app's own storage was wiped, the store's was not.
    await givePlus({ plan: 'monthly', now: NOW - DAY });
    await saveState(atPaywall());
    await h.render(<Index />);
    await h.tick(300);
    // The store already tells the app on start: no restore needed, and no paywall in the way.
    expect((await storedState()).subscription).toMatchObject({ status: 'trial', planId: 'monthly' });
  });
});

describe('closing the onboarding paywall', () => {
  /** The toast is drawn by whichever screen is up: this stands in for the tab the app opens on. */
  function ToastText() {
    return <Text>{useApp().toast}</Text>;
  }
  const atWinback = (over: Partial<Persisted> = {}) => atPaywall({ phase: 'winback', ...over });

  it.each([
    ['the X', 'paywall-close'],
    ['"Not now"', 'paywall-not-now'],
  ])('%s on the softer offer opens the app on the free board, not on the locked feed', async (_name, button) => {
    await saveState(atWinback());
    await h.render(
      <>
        <Index />
        <ToastText />
      </>,
    );
    expect(h.target(button).props.accessibilityLabel).toBe('Not now');
    await h.press(button);

    expect(h.screen()).not.toContain('A SOFTER OFFER');
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/profile']);
    expect(h.screen()).toContain('Board stays free. Scroll needs Plus.');
    expect(analytics.propsOf('paywall_closed')).toEqual([{ mode: 'winback' }]);
    await h.tick(300);
    const stored = await storedState();
    expect(stored.phase).toBe('app');
    expect(stored.subscription).toEqual({ status: 'none' });
  });

  it('the board it opens on is free, and the feed behind it is still locked', async () => {
    await saveState(atWinback());
    await h.render(<Index />);
    await h.press('paywall-close');
    await h.tick(300);

    await h.restart();
    await h.render(
      <>
        <ProfileScreen />
        <FeedScreen />
      </>,
    );
    expect(h.screen()).toContain('My 2027 board');
    expect(h.screen()).toContain('Free board only');
    expect(h.exists('plus-gate-feed')).toBe(true);
  });

  it('opens on the board again on the next start, while there is no Plus', async () => {
    await saveState(inApp());
    await h.render(<Index />);
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/profile']);
  });

  it('opens on the feed for someone with Plus, and for a trial kept from an older build', async () => {
    await saveState(inApp({ subscription: await givePlus({ now: NOW }) }));
    await h.render(<Index />);
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/feed']);

    await h.restart();
    await AsyncStorage.clear();
    fakeRouter.reset();
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, savedAt: 1, state: { ...inApp(), subscription: { kind: 'trial', plan: 'annual', endsAt: 'Dec 18, 2026' } } }));
    await h.render(<Index />);
    await h.tick(300);
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/feed']);
  });

  it('closing the softer offer with Plus already on goes to the feed, with nothing said about needing Plus', async () => {
    await saveState(atWinback({ subscription: await givePlus({ now: NOW }) }));
    await h.render(
      <>
        <Index />
        <ToastText />
      </>,
    );
    await h.press('paywall-close');
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/feed']);
    expect(h.screen()).not.toContain('Scroll needs Plus');
  });

  it('a purchase on the softer offer still goes to the feed', async () => {
    await saveState(atWinback());
    await h.render(<Index />);
    await buy();
    await h.tick(1000);
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/feed']);
  });

  it('a restore on the softer offer that finds a plan still goes to the feed', async () => {
    serve('restorable');
    await saveState(atWinback());
    await h.render(<Index />);
    await h.press('Restore purchases');
    await h.tick(900);
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/feed']);
    await h.tick(300);
    expect((await storedState()).subscription).toMatchObject({ status: 'active', planId: 'annual' });
  });

  it('shows the softer offer once, and then the app, with the board still free', async () => {
    await saveState(atPaywall());
    await h.render(<Index />);
    expect(h.labels('button')).toContain('Back');
    await h.press('paywall-close');

    // The win-back: one plan, its own price, no countdown.
    let screen = h.screen();
    expect(screen).toContain('A SOFTER OFFER');
    expect(plans()).toEqual(['Annual, first year plan, $39.99 / year. Softer offer. No countdown. 7 days free. Special offer.']);
    expect(screen).toContain('Start trial at $39.99 / year');
    expect(screen).not.toMatch(/(minutes|hours|seconds) left|ends in \d|offer ends|hurry|last chance|only today|\d+ spots/i);
    expect(analytics.propsOf('paywall_closed')).toEqual([{ mode: 'paywall' }]);
    expect(analytics.propsOf('paywall_shown')).toEqual([
      { mode: 'paywall', source: 'onboarding', region: 'US' },
      { mode: 'winback', source: 'onboarding', region: 'US' },
    ]);

    // Closing that one goes into the app. No third offer.
    await h.press('paywall-close');
    screen = h.screen();
    expect(screen).not.toContain('A SOFTER OFFER');
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/profile']);
    expect(analytics.propsOf('paywall_closed')).toEqual([{ mode: 'paywall' }, { mode: 'winback' }]);
    await h.tick(300);
    const stored = await storedState();
    expect(stored.phase).toBe('app');
    expect(stored.subscription).toEqual({ status: 'none' });
  });

  it('sells the softer offer at its own price', async () => {
    await saveState(atPaywall({ phase: 'winback', region: 'AR' }));
    await h.render(<Index />);
    expect(plans()).toEqual(['Annual, first year plan, $19.99 / year. Softer offer for Argentina. No countdown. Special offer.']);
    await buy();
    expect(analytics.propsOf('trial_started')).toEqual([{ plan: 'winback', trial_days: 7, region: 'AR', price: 19.99 }]);
    await h.tick(1400);
    expect((await storedState()).subscription).toMatchObject({ status: 'trial', planId: 'winback' });
  });
});

describe('the paywall inside the app', () => {
  it('opened from a gate: closing goes back to the tab, with no win-back', async () => {
    fakeRouter.params = { source: 'gate', from: 'plan' };
    await saveState(inApp());
    await h.render(<PaywallRoute />);

    expect(plans()).toHaveLength(2);
    expect(analytics.propsOf('paywall_shown')).toEqual([{ mode: 'paywall', source: 'gate', region: 'US' }]);
    // No way "back" into onboarding from here.
    expect(h.labels('button')).not.toContain('Back');

    await h.press('paywall-close');
    expect(fakeRouter.calls).toEqual([{ method: 'back' }]);
    expect(h.screen()).not.toContain('A SOFTER OFFER');
    expect(analytics.propsOf('paywall_shown')).toHaveLength(1);
    await h.tick(300);
    expect((await storedState()).phase).toBe('app');
  });

  it('goes to the tab it came from when there is nothing to go back to', async () => {
    fakeRouter.params = { source: 'gate', from: 'plan' };
    fakeRouter.canGoBack = false;
    await saveState(inApp());
    await h.render(<PaywallRoute />);
    await h.press('paywall-close');
    expect(fakeRouter.calls).toEqual([{ method: 'replace', href: '/(tabs)/plan' }]);
  });

  it('a purchase unlocks the tab and lands back on it', async () => {
    fakeRouter.params = { source: 'gate', from: 'feed' };
    await saveState(inApp());
    await h.render(
      <>
        <FeedScreen />
        <PaywallRoute />
      </>,
    );
    expect(h.exists('plus-gate-feed')).toBe(true);

    await buy();
    expect(h.screen()).toContain("You're in, Emi");
    // The tab underneath is already open.
    expect(h.exists('plus-gate-feed')).toBe(false);
    expect(fakeRouter.calls).toEqual([]);
    await h.tick(1000);
    expect(fakeRouter.calls).toEqual([{ method: 'back' }]);
    await h.tick(300);
    expect((await storedState()).subscription).toMatchObject({ status: 'trial', planId: 'annual' });
    expect(analytics.propsOf('paywall_shown')).toEqual([{ mode: 'paywall', source: 'gate', region: 'US' }]);
  });

  it('a restore that finds a plan lands back on the tab too', async () => {
    serve('restorable');
    fakeRouter.params = { source: 'profile', from: 'profile' };
    await saveState(inApp());
    await h.render(<PaywallRoute />);
    expect(analytics.propsOf('paywall_shown')).toEqual([{ mode: 'paywall', source: 'profile', region: 'US' }]);
    await h.press('Restore purchases');
    await h.tick(900);
    expect(fakeRouter.calls).toEqual([{ method: 'back' }]);
  });

  it('is skipped by someone who already has Plus', async () => {
    fakeRouter.params = { source: 'profile', from: 'profile' };
    await saveState(inApp({ subscription: await givePlus({ now: NOW }) }));
    await h.render(<PaywallRoute />);
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/profile']);
    expect(plans()).toEqual([]);
    expect(analytics.events()).not.toContain('paywall_shown');
  });

  it('sends someone still in onboarding to the start', async () => {
    fakeRouter.params = { source: 'gate', from: 'feed' };
    await saveState(atPaywall({ phase: 'onboarding' }));
    await h.render(<PaywallRoute />);
    expect(fakeRouter.sent('redirect')).toEqual(['/']);
  });

  it('falls back on a known tab for a link with odd parameters', async () => {
    fakeRouter.params = { source: 'elsewhere', from: '../../admin' };
    fakeRouter.canGoBack = false;
    await saveState(inApp());
    await h.render(<PaywallRoute />);
    expect(analytics.propsOf('paywall_shown')).toEqual([{ mode: 'paywall', source: 'gate', region: 'US' }]);
    await h.press('paywall-close');
    expect(fakeRouter.calls).toEqual([{ method: 'replace', href: '/(tabs)/feed' }]);
  });
});
