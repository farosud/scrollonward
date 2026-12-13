/**
 * Analytics on the real screens: the funnel from onboarding to a purchase, in
 * order; the drop and card events; a feed card counted once; the screen name
 * on a route change; and who the events belong to. Everything lands in the
 * memory adapter. Nothing is sent anywhere.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';

import FeedScreen from '@/app/(tabs)/feed';
import ProfileScreen from '@/app/(tabs)/profile';
import Index from '@/app/index';
import { ScreenTracker } from '@/src/components/ScreenTracker';
import { hasPlus } from '@/src/services/purchases/entitlement';
import { MOCK_STORE_KEY, createMockPurchases } from '@/src/services/purchases/mock';
import { resetServices, setServices } from '@/src/services/registry';
import { defaults, type Persisted } from '@/src/state/schema';
import { saveState } from '@/src/state/storage';
import { givePlus } from '@/src/testing/purchases';
import { fakeRouter } from '@/src/testing/router';
import { createHarness, storedState, type Harness } from '@/src/testing/screens';

import { createMemoryAnalytics, type MemoryAnalytics } from '../adapters';
import { EVENT_NAMES } from '../events';
import { ANALYTICS_KEY } from '../identity';
import { resetFirstTimes } from '../track';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('expo-router', () => jest.requireActual('@/src/testing/router').routerMock());
jest.mock('react-native-reanimated', () => jest.requireActual('@/src/testing/reanimated').reanimatedMock({ scroll: true }));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args) }));

const NOW = Date.UTC(2026, 11, 13, 15, 0);

let h: Harness;
let analytics: MemoryAnalytics;
let fetchSpy: jest.SpyInstance;

const state = (over: Partial<Persisted> = {}): Persisted => ({ ...defaults, city: 'Mendoza', goalIds: ['tango', 'run'], ...over });
const identifies = () => analytics.calls.flatMap((c) => (c.type === 'identify' ? [c] : []));
const screens = () => analytics.calls.flatMap((c) => (c.type === 'screen' ? [c.name] : []));

/** Scrolls the feed so that card `index` is the one on screen. */
async function scrollToCard(index: number) {
  const list = h.root.container.queryAll((i) => typeof i.props.onScroll === 'function' && !i.props.horizontal)[0];
  await React.act(async () =>
    list.props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: index * 700 }, layoutMeasurement: { width: 390, height: 700 }, contentSize: { width: 390, height: 70_000 } } }),
  );
  await h.tick();
}

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  fakeRouter.reset();
  resetFirstTimes();
  analytics = createMemoryAnalytics();
  setServices({ analytics, purchases: createMockPurchases({ delayMs: 0 }) });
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
  // Whatever a test did, only catalogue events were sent, and none carries what a person typed.
  for (const call of analytics.calls) {
    if (call.type !== 'capture') continue;
    expect(EVENT_NAMES).toContain(call.event);
    expect(JSON.stringify(call.props)).not.toMatch(/Emi|Mendoza|milonga|at home in my own city|https?:/);
  }
});

describe('the funnel', () => {
  it('fires in order from the last onboarding steps through the paywall to the purchase', async () => {
    await saveState(state({ phase: 'onboarding', onboardingStep: 'reminders' }));
    await h.render(<Index />);
    await h.press('Continue');
    await h.press('See plans');
    expect(h.screen()).toContain('Start 7-day free trial');

    await h.press('Monthly plan, $12.99 / month. 3-day trial. Cancel any time.');
    await h.press('Annual plan, $59.99 / year. About $5 a month. 7 days free. Best value · Save 61%.');
    await h.press('paywall-cta');
    await h.press('paywall-confirm');
    await h.tick(1100);

    expect(analytics.events()).toEqual([
      'onboarding_step_viewed',
      'onboarding_step_completed',
      'onboarding_step_viewed',
      'onboarding_step_completed',
      'onboarding_completed',
      'paywall_shown',
      'plan_selected',
      'plan_selected',
      'trial_started',
      'purchase_completed',
    ]);
    expect(analytics.propsOf('onboarding_step_viewed')).toEqual([
      { step: 'reminders', index: 13 },
      { step: 'trial', index: 14 },
    ]);
    expect(analytics.propsOf('onboarding_step_completed')).toEqual([{ step: 'reminders' }, { step: 'trial' }]);
    expect(analytics.propsOf('paywall_shown')).toEqual([{ mode: 'paywall', source: 'onboarding', region: 'US' }]);
    expect(analytics.propsOf('plan_selected')).toEqual([{ plan: 'monthly' }, { plan: 'annual' }]);
    expect(analytics.propsOf('trial_started')).toEqual([{ plan: 'annual', trial_days: 7, region: 'US', price: 59.99 }]);
    expect(analytics.propsOf('purchase_completed')).toEqual([{ plan: 'annual', region: 'US', price: 59.99, currency: 'USD' }]);
    expect(fakeRouter.sent('redirect')).toEqual(['/(tabs)/feed']);
  });

  it('fires in order when the paywall is closed twice instead', async () => {
    await saveState(state({ phase: 'onboarding', onboardingStep: 'trial' }));
    await h.render(<Index />);
    await h.press('See plans');
    await h.press('paywall-close');
    await h.press('paywall-close');

    expect(analytics.events()).toEqual([
      'onboarding_step_viewed',
      'onboarding_step_completed',
      'onboarding_completed',
      'paywall_shown',
      'paywall_closed',
      'paywall_shown',
      'paywall_closed',
    ]);
    expect(analytics.propsOf('paywall_closed')).toEqual([{ mode: 'paywall' }, { mode: 'winback' }]);
  });

  it('counts a skipped step as skipped, not completed', async () => {
    await saveState(state({ phase: 'onboarding', onboardingStep: 'dropzone' }));
    await h.render(<Index />);
    await h.press('Skip for now');
    expect(analytics.events()).toEqual(['onboarding_step_viewed', 'onboarding_step_skipped', 'onboarding_step_viewed']);
    expect(analytics.propsOf('onboarding_step_skipped')).toEqual([{ step: 'dropzone' }]);
    expect(analytics.propsOf('onboarding_step_viewed')).toEqual([
      { step: 'dropzone', index: 4 },
      { step: 'love', index: 5 },
    ]);
  });
});

describe('drops', () => {
  it('count a goal added from a text drop and from a link drop, without the text or the link', async () => {
    await saveState(state({ phase: 'onboarding', onboardingStep: 'dropzone', goalIds: [], board: [] }));
    await h.render(<Index />);
    analytics.clear();

    await h.press('Text');
    await h.press('Use sample text');
    await h.press('Add', 600);
    expect(analytics.propsOf('goal_added')).toEqual([{ source: 'text', goal_id: 'run', band: expect.stringMatching(/^(high|medium|low)$/), guess_source: 'local' }]);

    await h.press('Link');
    await h.press('Paste sample', 2500);
    await h.press('Confirm: dance tango');
    expect(analytics.propsOf('link_unfurled')).toEqual([
      { provider: expect.any(String), source: expect.any(String), quality: expect.stringMatching(/^(rich|fallback)$/), band: expect.any(String), guess_source: 'local' },
    ]);
    expect(analytics.propsOf('goal_added')[1]).toMatchObject({ source: 'link', goal_id: 'tango', guess_source: 'local' });
    expect(analytics.events()).toEqual(['goal_added', 'link_unfurled', 'goal_added']);
  });
});

describe('the feed', () => {
  async function openFeed() {
    await saveState(state({ phase: 'app', subscription: await givePlus({ now: NOW }) }));
    await h.render(<FeedScreen />);
  }
  /** The title of the first card on screen that has an action rail. */
  const firstTitle = () => {
    const label = h.labels('button').find((l) => /^Save /.test(l));
    if (!label) throw new Error(`No card to act on. Buttons:\n${h.labels('button').join('\n')}`);
    return label.replace(/^Save /, '');
  };

  it('counts a card once, when it comes on screen, however often it comes back', async () => {
    await openFeed();
    expect(analytics.propsOf('feed_card_seen')).toEqual([{ card_kind: expect.any(String), goal_id: expect.stringMatching(/^(tango|run)$/), position: 0 }]);

    await scrollToCard(1);
    await scrollToCard(2);
    expect(analytics.propsOf('feed_card_seen').map((p) => p.position)).toEqual([0, 1, 2]);

    // Back up and down again, and the same position reported twice: nothing new.
    await scrollToCard(1);
    await scrollToCard(0);
    await scrollToCard(2);
    await scrollToCard(2);
    expect(analytics.propsOf('feed_card_seen')).toHaveLength(3);

    // Leaving the tab and coming back in the same run of the app: still nothing new.
    await h.restart();
    await h.render(<FeedScreen />);
    await scrollToCard(1);
    expect(analytics.propsOf('feed_card_seen')).toHaveLength(3);

    await scrollToCard(3);
    expect(analytics.propsOf('feed_card_seen').map((p) => p.position)).toEqual([0, 1, 2, 3]);
  });

  it('does not count cards while the tab is not the one on screen', async () => {
    fakeRouter.focused = false;
    await openFeed();
    expect(analytics.events()).not.toContain('feed_card_seen');
  });

  it('counts save, unsave, "Did it" (the like) and "less like this"', async () => {
    await openFeed();
    const title = firstTitle();
    analytics.clear();

    await h.press(`Save ${title}`);
    await h.press(`Remove ${title} from saved`);
    await h.press(`Mark ${title} as done`);
    // A second tap says "already done" and is not a second like.
    await h.press(`${title} marked as done`);
    await h.press('Show less like this');

    const card = { card_kind: expect.any(String), goal_id: expect.stringMatching(/^(tango|run)$/), surface: 'feed' };
    expect(analytics.events().filter((e) => e.startsWith('card_'))).toEqual(['card_saved', 'card_unsaved', 'card_liked', 'card_less']);
    for (const event of ['card_saved', 'card_unsaved', 'card_liked', 'card_less']) expect(analytics.propsOf(event)).toEqual([card]);
  });

  it('counts a card added to the plan once', async () => {
    await openFeed();
    const title = firstTitle();
    analytics.clear();

    await h.press(`Add ${title} to this week's plan`);
    // Already planned: the second tap says so and is not counted again.
    await h.press(`${title} is in this week's plan`);
    expect(analytics.propsOf('card_planned')).toEqual([{ card_kind: expect.any(String), goal_id: expect.any(String), surface: 'feed' }]);
  });
});

describe('screens', () => {
  it('sends the screen name on every route change, with no ids in it', async () => {
    fakeRouter.pathname = '/';
    await h.render(<ScreenTracker />);
    fakeRouter.pathname = '/feed';
    await h.render(<ScreenTracker />);
    await h.render(<ScreenTracker />);
    fakeRouter.pathname = '/paywall';
    await h.render(<ScreenTracker />);
    fakeRouter.pathname = '/goal/8f3a91c2';
    await h.render(<ScreenTracker />);
    expect(screens()).toEqual(['home', 'feed', 'paywall', 'goal/:id']);
  });
});

describe('identity', () => {
  it('identifies on start with an anonymous id and four coarse traits', async () => {
    await saveState(state({ phase: 'app', region: 'AR', languages: ['Spanish'], name: 'Emi' }));
    await h.render(<ProfileScreen />);

    const [first] = identifies();
    expect(first.distinctId).toMatch(/^anon_[a-z0-9]{24}$/);
    expect(first.traits).toEqual({ region: 'AR', locale: 'es', plan_status: 'none', goal_count: '2-3' });
    expect(JSON.parse((await AsyncStorage.getItem(ANALYTICS_KEY))!)).toEqual({ id: first.distinctId });
  });

  it('keeps the same id across restarts, and sends the traits again when one changes', async () => {
    await saveState(state({ phase: 'app' }));
    await h.render(<ProfileScreen />);
    const id = identifies()[0].distinctId;
    const before = identifies().length;

    // A third goal is still "2-3": no trait changed, so nothing is sent.
    await h.press('Add Meditate every morning to your board');
    await h.tick(300);
    expect(identifies().length).toBe(before);
    // A fourth moves the bucket.
    const next = h.labels('button').find((l) => /^Add .* to your board$/.test(l))!;
    await h.press(next);
    await h.tick(300);
    expect(identifies().length).toBe(before + 1);
    expect(identifies().at(-1)).toMatchObject({ distinctId: id, traits: { goal_count: '4-6' } });

    await h.restart();
    analytics.clear();
    await h.render(<ProfileScreen />);
    expect(identifies()[0].distinctId).toBe(id);
  });

  it('"Reset demo" forgets the person: a new id, an empty store, the first screen', async () => {
    await saveState(state({ phase: 'app', subscription: await givePlus({ now: NOW }) }));
    await h.render(<ProfileScreen />);
    const id = identifies()[0].distinctId;
    expect(h.screen()).toContain('FREE TRIAL');

    await h.press('Reset demo');
    await h.tick(400);

    expect(analytics.calls.some((c) => c.type === 'reset')).toBe(true);
    const after = identifies().at(-1)!;
    expect(after.distinctId).toMatch(/^anon_[a-z0-9]{24}$/);
    expect(after.distinctId).not.toBe(id);
    expect(after.traits).toMatchObject({ plan_status: 'none', goal_count: '0' });
    expect(fakeRouter.sent('replace')).toEqual(['/']);

    // The pretend purchase is gone with it, so the demo starts free again.
    expect(await AsyncStorage.getItem(MOCK_STORE_KEY)).toBeNull();
    expect(hasPlus(await createMockPurchases({ delayMs: 0 }).getCustomerInfo())).toBe(false);
    expect(h.screen()).toContain('Free board only');

    await h.restart();
    await h.render(<ProfileScreen />);
    expect((await storedState()).subscription).toEqual({ status: 'none' });
  });
});
