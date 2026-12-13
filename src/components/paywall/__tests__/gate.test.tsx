/**
 * Free vs Plus on the real tabs: Feed and Plan show a calm gate to someone on
 * the free tier and the screen itself during a trial or on an active plan.
 * Explore and Profile stay free. The store here is the mock one, with no delay.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';

import ExploreScreen from '@/app/(tabs)/explore';
import FeedScreen from '@/app/(tabs)/feed';
import PlanScreen from '@/app/(tabs)/plan';
import ProfileScreen from '@/app/(tabs)/profile';
import { createMemoryAnalytics, type MemoryAnalytics } from '@/src/services/analytics/adapters';
import { resetFirstTimes } from '@/src/services/analytics/track';
import { MOCK_STORE_KEY, createMockPurchases, type PurchasesScenario } from '@/src/services/purchases/mock';
import { getServices, resetServices, setServices } from '@/src/services/registry';
import type { FeedRequest } from '@/src/services/types';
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
let asked: FeedRequest[];
let fetchSpy: jest.SpyInstance;

/** The registry as the app wires it, with a store that answers at once and a note of every feed request. */
function serve(scenario: PurchasesScenario = 'ok') {
  const content = getServices().content;
  setServices({
    analytics,
    purchases: createMockPurchases({ delayMs: 0, scenario }),
    content: {
      feedPage(req) {
        asked.push(req);
        return content.feedPage(req);
      },
    },
  });
}

const inApp = (over: Partial<Persisted> = {}): Persisted => ({ ...defaults, phase: 'app', city: 'Mendoza', goalIds: ['tango', 'run'], ...over });
const feedRequests = () => asked.filter((r) => !r.only);

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  fakeRouter.reset();
  resetFirstTimes();
  analytics = createMemoryAnalytics();
  asked = [];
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

describe('on the free tier', () => {
  it('Feed shows the gate, and asks for no cards', async () => {
    await saveState(inApp());
    await h.render(<FeedScreen />);

    expect(h.exists('plus-gate-feed')).toBe(true);
    const screen = h.screen();
    expect(screen).toContain('Your endless scroll is part of Plus');
    expect(screen).toContain('Lessons, places and ideas for your goals, one card at a time. It opens with a free trial.');
    expect(screen).toContain('2 goals on your board are ready to go.');
    expect(screen).toContain('Start free trial');
    expect(screen).toContain('Restore purchases');
    expect(screen).toContain('Your board, drops and Explore stay free.');
    // Calm: no countdown, no scarcity, nothing about missing out.
    expect(screen).not.toMatch(/hurry|only \d|left|last chance|expires|miss/i);
    expect(feedRequests()).toEqual([]);
    expect(analytics.propsOf('gate_shown')).toEqual([{ feature: 'feed' }]);
  });

  it('Plan shows the gate', async () => {
    await saveState(inApp({ goalIds: ['tango'] }));
    await h.render(<PlanScreen />);

    expect(h.exists('plus-gate-plan')).toBe(true);
    const screen = h.screen();
    expect(screen).toContain('Your weekly plan is part of Plus');
    expect(screen).toContain('1 goal on your board is ready to go.');
    expect(screen).not.toContain('Sunday check-in');
    expect(analytics.propsOf('gate_shown')).toEqual([{ feature: 'plan' }]);
  });

  it('says nothing about goals while the board is empty', async () => {
    await saveState(inApp({ goalIds: [] }));
    await h.render(<PlanScreen />);
    expect(h.exists('plus-gate-plan')).toBe(true);
    expect(h.screen()).not.toMatch(/on your board (is|are) ready/);
  });

  it('"Start free trial" opens the paywall and remembers the tab to come back to', async () => {
    await saveState(inApp());
    await h.render(<FeedScreen />);
    await h.press('gate-start-trial');
    expect(fakeRouter.sent('push')).toEqual([{ pathname: '/paywall', params: { source: 'gate', from: 'feed' } }]);

    fakeRouter.reset();
    await h.restart();
    await h.render(<PlanScreen />);
    await h.press('Start free trial');
    expect(fakeRouter.sent('push')).toEqual([{ pathname: '/paywall', params: { source: 'gate', from: 'plan' } }]);
  });

  it('counts the gate when the tab is looked at, not while it sits behind another', async () => {
    fakeRouter.focused = false;
    await saveState(inApp());
    await h.render(<FeedScreen />);
    expect(h.exists('plus-gate-feed')).toBe(true);
    expect(analytics.events()).not.toContain('gate_shown');
  });

  it('"Restore purchases" with nothing to restore says so and stays put', async () => {
    await saveState(inApp());
    await h.render(<FeedScreen />);
    await h.press('Restore purchases');

    expect(h.screen()).toContain('Nothing to restore on this account yet.');
    expect(h.exists('plus-gate-feed')).toBe(true);
    expect(analytics.events().filter((e) => e.startsWith('restore_'))).toEqual(['restore_started', 'restore_completed']);
    expect(analytics.propsOf('restore_completed')).toEqual([{ restored: false }]);
  });

  it('"Restore purchases" that finds a plan opens the tab on the spot', async () => {
    serve('restorable');
    await saveState(inApp());
    await h.render(<FeedScreen />);
    expect(h.exists('plus-gate-feed')).toBe(true);

    await h.press('Restore purchases');
    await h.layout();
    await h.tick(300);

    expect(h.exists('plus-gate-feed')).toBe(false);
    expect(feedRequests().length).toBeGreaterThan(0);
    expect(analytics.propsOf('restore_completed')).toEqual([{ restored: true }]);
    expect((await storedState()).subscription).toMatchObject({ status: 'active', planId: 'annual' });
  });

  it('a restore that cannot reach the store says so, kindly', async () => {
    setServices({
      purchases: {
        ...createMockPurchases({ delayMs: 0 }),
        restorePurchases: async () => {
          throw new Error('offline');
        },
      },
    });
    await saveState(inApp());
    await h.render(<PlanScreen />);
    await h.press('Restore purchases');
    expect(h.screen()).toContain('Restore did not go through. Try again in a moment.');
    expect(h.exists('plus-gate-plan')).toBe(true);
  });

  it('keeps Explore and Profile open', async () => {
    await saveState(inApp());
    await h.render(<ExploreScreen />);
    expect(h.screen()).toContain('cards for your goals');
    expect(h.screen()).not.toContain('part of Plus');
    expect(asked.filter((r) => r.only).length).toBeGreaterThan(0);

    await h.restart();
    await h.render(<ProfileScreen />);
    expect(h.screen()).toContain('Free board only');
    expect(h.screen()).not.toContain('part of Plus');
  });
});

describe('with Plus', () => {
  it('a trial opens Feed and Plan', async () => {
    const subscription = await givePlus({ now: NOW });
    expect(subscription.status).toBe('trial');
    await saveState(inApp({ subscription }));

    await h.render(<FeedScreen />);
    expect(h.exists('plus-gate-feed')).toBe(false);
    expect(h.screen()).not.toContain('part of Plus');
    expect(feedRequests().length).toBeGreaterThan(0);
    expect(h.screen()).toMatch(/Helps: (Run a 10k|Dance tango)/);

    await h.restart();
    await h.render(<PlanScreen />);
    expect(h.exists('plus-gate-plan')).toBe(false);
    expect(h.screen()).toContain('Sunday check-in');
    expect(analytics.events()).not.toContain('gate_shown');
  });

  it('an active plan opens Feed and Plan', async () => {
    // Bought a month ago: the 7-day trial is long over and the plan is paid.
    const subscription = await givePlus({ now: NOW - 30 * DAY });
    await saveState(inApp({ subscription }));

    await h.render(<FeedScreen />);
    await h.tick(300);
    expect((await storedState()).subscription.status).toBe('active');
    expect(h.exists('plus-gate-feed')).toBe(false);
    expect(feedRequests().length).toBeGreaterThan(0);

    await h.restart();
    await h.render(<PlanScreen />);
    expect(h.exists('plus-gate-plan')).toBe(false);
    expect(h.screen()).toContain('Sunday check-in');
  });

  it('opens on a cold start from the stored copy when the store does not answer', async () => {
    const subscription = await givePlus({ now: NOW });
    setServices({
      purchases: {
        ...createMockPurchases({ delayMs: 0 }),
        getCustomerInfo: async () => {
          throw new Error('offline');
        },
      },
    });
    await saveState(inApp({ subscription }));
    await h.render(<PlanScreen />);
    expect(h.exists('plus-gate-plan')).toBe(false);
  });

  it('never caps the feed: it keeps handing out pages', async () => {
    await saveState(inApp({ subscription: await givePlus({ now: NOW }) }));
    await h.render(<FeedScreen />);
    const pages = feedRequests();
    expect(pages.length).toBeGreaterThan(0);
    const page = await getServices().content.feedPage(pages[pages.length - 1]);
    expect(page.nextCursor).toBeTruthy();
    expect(h.labels()).toContain('Endless feed. No daily total.');
  });
});

describe('the store is the source of truth', () => {
  const trial: Persisted['subscription'] = { status: 'trial', planId: 'annual', startedAt: new Date(NOW - 2 * DAY).toISOString(), trialEndsAt: new Date(NOW + 5 * DAY).toISOString() };

  it('a plan the store says has lapsed has ended: the gate comes back', async () => {
    const expiredAt = new Date(NOW - DAY).toISOString();
    await AsyncStorage.setItem(MOCK_STORE_KEY, JSON.stringify({ version: 1, synced: true, owned: { productIdentifier: 'so_plus_annual', state: { status: 'expired', planId: 'annual', expiredAt } } }));
    await saveState(inApp({ subscription: trial }));
    await h.render(<FeedScreen />);
    await h.tick(300);

    expect(h.exists('plus-gate-feed')).toBe(true);
    expect((await storedState()).subscription).toEqual({ status: 'expired', planId: 'annual', expiredAt });
  });

  it('a demo plan saved as ended with nothing in the store was ended by mistake: the tab opens again', async () => {
    await saveState(inApp({ subscription: { status: 'expired', planId: 'annual', expiredAt: new Date(NOW - DAY).toISOString() } }));
    await h.render(<FeedScreen />);
    await h.tick(300);

    expect(h.exists('plus-gate-feed')).toBe(false);
    expect(feedRequests().length).toBeGreaterThan(0);
    expect((await storedState()).subscription).toMatchObject({ status: 'active', planId: 'annual' });
  });

  it('a demo trial from a build older than the mock store stays a trial: the tab stays open', async () => {
    // Those builds kept the purchase in the app's state, and the store has no record of it.
    await saveState(inApp({ subscription: trial }));
    await h.render(<FeedScreen />);
    await h.tick(300);

    expect(h.exists('plus-gate-feed')).toBe(false);
    expect(feedRequests().length).toBeGreaterThan(0);
    expect((await storedState()).subscription).toEqual(trial);
  });
});
