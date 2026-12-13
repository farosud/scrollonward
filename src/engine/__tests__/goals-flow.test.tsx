/**
 * End to end, on the real screens: goals dropped in onboarding are the goals
 * Feed and Explore ask the content engine for, and Explore pages, filters and
 * fails gracefully. Nothing here touches the network.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { act } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot, type Root, type TestInstance } from 'test-renderer';

import ExploreScreen from '@/app/(tabs)/explore';
import FeedScreen from '@/app/(tabs)/feed';
import { DropzoneStep } from '@/src/components/onboarding/steps/DropzoneStep';
import { noopAnalytics } from '@/src/services/analytics/adapters';
import { PLACES_SEARCH_URL } from '@/src/services/content/adapters/places';
import { resetServices, setServices } from '@/src/services/registry';
import type { FeedContentService, FeedRequest } from '@/src/services/types';
import { AppProvider, HydrationGate } from '@/src/state/AppContext';
import { defaults } from '@/src/state/schema';
import { saveState } from '@/src/state/storage';
import { givePlus } from '@/src/testing/purchases';

import { createEngineServices, type EngineServiceOptions } from '../service';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: jest.fn() }), useIsFocused: () => true, useLocalSearchParams: () => ({}) }));
jest.mock('react-native-reanimated', () => jest.requireActual('@/src/testing/reanimated').reanimatedMock());
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args) }));

// Wednesday 2 Dec 2026, 15:00 in Mendoza (UTC-3).
const NOW = Date.UTC(2026, 11, 2, 18, 0);
const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

type Stage = 'onboarding' | 'tabs' | 'explore' | 'feed';

/** As the app does it: the onboarding step first, then the tabs, all under one provider and its stored state. */
function App({ stage }: { stage: Stage }) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <AppProvider>
        <HydrationGate>
          {stage === 'onboarding' ? <DropzoneStep /> : null}
          {stage === 'tabs' || stage === 'feed' ? <FeedScreen /> : null}
          {stage === 'tabs' || stage === 'explore' ? <ExploreScreen /> : null}
        </HydrationGate>
      </AppProvider>
    </SafeAreaProvider>
  );
}

let root: Root;
let fetchSpy: jest.SpyInstance;

const tick = (ms = 50) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

/** The test renderer measures nothing: every view that asks for its size gets a phone-sized box. */
async function layout() {
  for (const view of root.container.queryAll((i) => typeof i.props.onLayout === 'function')) {
    await act(async () => view.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } } }));
  }
}

async function render(stage: Stage) {
  await act(async () => root.render(<App stage={stage} />));
  await tick();
  await layout();
  await tick();
}

const words = (node: TestInstance) => node.children.filter((c) => typeof c === 'string').join('');
/** Everything on screen, as text. */
const screen = () => root.container.queryAll((i) => i.type === 'Text').map(words).join('\n');
/** Accessibility labels on screen, optionally for one role. */
const labels = (role?: string) =>
  root.container
    .queryAll((i) => typeof i.props.accessibilityLabel === 'string' && (!role || i.props.accessibilityRole === role))
    .map((i) => i.props.accessibilityLabel as string);
/** The cards Explore shows: each says what it is and which goal it helps. */
const tiles = () => labels('button').filter((l) => / Helps /.test(l));

/** Something to tap, by its accessibility label or by its text. */
function target(name: string): TestInstance {
  const byLabel = root.container.queryAll((i) => i.props.accessibilityLabel === name && typeof i.props.onClick === 'function');
  if (byLabel.length) return byLabel[0];
  const byText = root.container.queryAll((i) => i.type === 'Text' && words(i) === name);
  for (let node: TestInstance | null = byText[0] ?? null; node; node = node.parent) {
    if (typeof node.props.onClick === 'function') return node;
  }
  throw new Error(`Nothing to press called "${name}". On screen:\n${labels().join('\n')}`);
}

async function press(name: string, wait = 50) {
  await act(async () => target(name).props.onClick({}));
  await tick(wait);
}

/** The registry's content service as the app wires it, with a fixed seed and clock, and a note of every request. */
function serve(opts: EngineServiceOptions = {}, wrap: (real: FeedContentService) => FeedContentService = (real) => real): FeedRequest[] {
  const asked: FeedRequest[] = [];
  const inner = wrap(createEngineServices({ seed: 5, now: () => NOW, ...opts }).content);
  setServices({
    analytics: noopAnalytics,
    content: {
      feedPage(req) {
        asked.push(req);
        return inner.feedPage(req);
      },
    },
  });
  return asked;
}

const last = (asked: FeedRequest[], kind: 'feed' | 'explore') => {
  const mine = asked.filter((r) => (kind === 'explore') === !!r.only);
  return mine[mine.length - 1];
};

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  // The feed is a Plus tab: these users are in their free trial, as the store tells the app on start.
  await givePlus();
  fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new Error('no network in tests');
  });
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  resetServices();
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
  jest.useRealTimers();
});

describe('goals from onboarding', () => {
  it('drive what Feed and Explore ask the engine for, and what they show', async () => {
    const asked = serve();
    await render('onboarding');

    // A text drop and a link drop, through the real step: the guesser reads them and the board takes the goals.
    await press('Text');
    await press('Use sample text');
    await press('Add', 600);
    expect(labels('image')).toEqual(['Run a 10k']);
    await press('Link');
    await press('Paste sample', 2500);
    await press('Confirm: dance tango');
    expect(labels('image').sort()).toEqual(['Dance tango', 'Run a 10k']);
    expect(asked).toEqual([]);

    await render('tabs');
    expect(last(asked, 'feed').goalIds).toEqual(['run', 'tango']);
    expect(last(asked, 'explore').goalIds).toEqual(['run', 'tango']);
    for (const req of asked) expect(req.goalIds).toEqual(['run', 'tango']);

    // Feed: a chip per goal, and cards for those goals.
    expect(labels('tab')).toEqual(expect.arrayContaining(['Show only Run a 10k', 'Show only Dance tango']));
    expect(screen()).toMatch(/Helps: (Run a 10k|Dance tango)/);
    // Explore: a chip per goal, and every card helps one of them. Nothing from the demo's stand-in goals.
    expect(labels('tab')).toEqual(expect.arrayContaining(['Running', 'Tango']));
    expect(tiles().length).toBeGreaterThan(12);
    for (const tile of tiles()) expect(tile).toMatch(/Helps (Run a 10k|Dance tango)$/);
    expect([...labels('tab'), ...tiles()].join('\n')).not.toMatch(/Paris/);
    expect(screen()).toContain('cards for your goals');
  });

  it('keep driving both screens as the board changes in the app', async () => {
    const asked = serve();
    await saveState({ ...defaults, phase: 'app', city: 'Mendoza', goalIds: ['tango'] });
    await render('tabs');
    expect(last(asked, 'explore')).toMatchObject({ goalIds: ['tango'], city: 'Mendoza', locale: 'en' });
    expect(last(asked, 'feed')).toMatchObject({ goalIds: ['tango'], city: 'Mendoza', locale: 'en' });

    // "Goals you might love" in Explore adds to the same board.
    await press('Add Meditate every morning to my board');
    expect(labels('tab')).toEqual(expect.arrayContaining(['Calm', 'Show only Meditate every morning']));
    await press('Show more cards');
    expect(last(asked, 'explore').goalIds).toEqual(['tango', 'calm']);
    expect(tiles().some((t) => t.endsWith('Helps Meditate every morning'))).toBe(true);

    // Picking one goal in Explore narrows Explore only.
    await press('Calm');
    expect(last(asked, 'explore').goalIds).toEqual(['calm']);
    expect(tiles().length).toBeGreaterThan(5);
    for (const tile of tiles()) expect(tile).toMatch(/Helps Meditate every morning$/);
    expect(asked.filter((r) => !r.only).every((r) => r.goalIds.includes('tango'))).toBe(true);
  });

  it('survive a stored board with stale goal ids', async () => {
    const asked = serve();
    // Written by hand: a taxonomy id from another build, an id that no longer exists, and junk.
    await saveState({ ...defaults, phase: 'app', goalIds: ['calm', 'dance-tango', 'retired-goal', 42, null, 'calm'] });
    await render('tabs');
    expect(last(asked, 'feed').goalIds).toEqual(['calm', 'tango']);
    expect(last(asked, 'explore').goalIds).toEqual(['calm', 'tango']);
    expect(labels('tab')).toEqual(expect.arrayContaining(['Calm', 'Tango', 'Show only Meditate every morning', 'Show only Dance tango']));
    expect(tiles().length).toBeGreaterThan(12);
    for (const tile of tiles()) expect(tile).toMatch(/Helps (Meditate every morning|Dance tango)$/);
  });
});

describe('Explore screen', () => {
  const board = () => saveState({ ...defaults, phase: 'app', city: 'Mendoza', goalIds: ['tango', 'paris'] });

  it('gives each tab the cards of its kind', async () => {
    const asked = serve();
    await board();
    await render('explore');
    for (const [tab, kind, label] of [['Lessons', 'lesson', 'Lesson'], ['Places', 'school', 'Place'], ['Events', 'event', 'Event'], ['Tips', 'tip', 'Tips'], ['Tidbits', 'tidbit', 'Tidbit'], ['Creators', 'creator', 'Creator']] as const) {
      await press(tab);
      expect(last(asked, 'explore')).toMatchObject({ only: [kind], goalIds: ['tango', 'paris'] });
      expect(tiles().length).toBeGreaterThan(0);
      for (const tile of tiles()) expect(tile.startsWith(`${label}: `)).toBe(true);
    }
    await press('Everything');
    expect(new Set(tiles().map((t) => t.split(':')[0])).size).toBeGreaterThan(4);
  });

  it('loads more on scroll and on "Show more", then says it has shown everything', async () => {
    const asked = serve();
    await board();
    await render('explore');
    await press('Lessons');
    const first = tiles();
    expect(first.length).toBeGreaterThan(10);
    expect(screen()).toMatch(/\d+\+ cards for your goals/);

    // Near the bottom of the page the next one is asked for.
    const calls = asked.length;
    const scroller = root.container.queryAll((i) => typeof i.props.onScroll === 'function' && !i.props.horizontal)[0];
    await act(async () => scroller.props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 2400 }, layoutMeasurement: { width: 390, height: 700 }, contentSize: { width: 390, height: 3200 } } }));
    await tick();
    expect(asked.length).toBeGreaterThan(calls);
    expect(tiles().length).toBeGreaterThan(first.length);
    expect(tiles().slice(0, first.length)).toEqual(first);

    for (let i = 0; i < 20 && labels('button').includes('Show more cards'); i++) await press('Show more cards');
    expect(labels('button')).not.toContain('Show more cards');
    expect(screen()).toContain('That is everything for now.');
    expect(screen()).toMatch(/\n\d+ cards for your goals/);
    expect(new Set(tiles()).size).toBe(tiles().length);
  });

  it('shows a placeholder while the first cards are on their way', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    serve({}, (real) => ({
      async feedPage(req) {
        await held;
        return real.feedPage(req);
      },
    }));
    await board();
    await render('explore');
    expect(labels('progressbar')).toEqual(['Loading cards']);
    expect(screen()).toContain('Finding cards for your goals');
    expect(tiles()).toEqual([]);
    expect(screen()).not.toContain('Nothing here yet');

    await act(async () => release());
    await tick();
    expect(labels('progressbar')).toEqual([]);
    expect(tiles().length).toBeGreaterThan(12);
  });

  it('says so when the cards do not load, and loads them on "Try again"', async () => {
    let fail = true;
    const asked = serve({}, (real) => ({
      async feedPage(req) {
        if (fail) throw new Error('offline');
        return real.feedPage(req);
      },
    }));
    await board();
    await render('explore');
    expect(screen()).toContain('The cards did not load');
    expect(screen()).not.toContain('Nothing here yet');
    expect(tiles()).toEqual([]);

    fail = false;
    await press('Try again');
    expect(screen()).not.toContain('The cards did not load');
    expect(tiles().length).toBeGreaterThan(12);

    // A later page that fails keeps the cards and offers the same way out.
    const before = tiles();
    fail = true;
    await press('Show more cards');
    expect(screen()).toContain('More cards did not load.');
    expect(tiles()).toEqual(before);
    // Scrolling on does not hammer a source that just failed: asking again is the user's call.
    const calls = asked.length;
    const scroller = root.container.queryAll((i) => typeof i.props.onScroll === 'function' && !i.props.horizontal)[0];
    await act(async () => scroller.props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 2400 }, layoutMeasurement: { width: 390, height: 700 }, contentSize: { width: 390, height: 3200 } } }));
    await tick();
    expect(asked.length).toBe(calls);
    fail = false;
    await press('Try again');
    expect(tiles().length).toBeGreaterThan(before.length);
  });

  it('searches the cards, with an empty state that leads back', async () => {
    serve();
    await board();
    await render('explore');
    const search = root.container.queryAll((i) => i.props.accessibilityLabel === 'Search lessons, places and events')[0];
    await act(async () => search.props.onChangeText('eiffel'));
    expect(tiles().length).toBeGreaterThan(0);
    for (const tile of tiles()) expect(tile).toMatch(/Helps Visit Paris$/);
    expect(screen()).toMatch(/results? for “eiffel”/);

    await act(async () => search.props.onChangeText('zzzz'));
    expect(tiles()).toEqual([]);
    expect(screen()).toContain('Nothing for “zzzz” yet');
    await press('Clear search and filters');
    expect(tiles().length).toBeGreaterThan(12);
  });

  it('has an empty state for a tab with nothing in it', async () => {
    // Local cards off and no events: the Events tab is opened on purpose, so it still asks, and finds none in a city with no curated events.
    serve();
    await saveState({ ...defaults, phase: 'app', city: 'Reykjavik', localCards: false, goalIds: ['tango'] });
    await render('explore');
    expect(tiles().some((t) => /^(Place|Event|Near you|This week near you)/.test(t))).toBe(false);
    await press('Events');
    expect(tiles()).toEqual([]);
    expect(screen()).toContain('Nothing here yet');
    expect(labels('progressbar')).toEqual([]);
    await press('Places');
    expect(tiles().length).toBeGreaterThan(0);
  });
});

describe('live places', () => {
  // Two places as Places API (New) text search returns them: one with a rating and a position, one with neither.
  const RATED = { id: 'pl1', displayName: { text: 'Real Studio' }, shortFormattedAddress: 'Av. San Martín 100', googleMapsUri: 'https://maps.google.com/?cid=1', rating: 4.6, userRatingCount: 128, location: { latitude: -32.9075, longitude: -68.8458 } };
  const BARE = { id: 'pl2', displayName: { text: 'New Salon' }, shortFormattedAddress: 'Calle Sarmiento 20', googleMapsUri: 'https://maps.google.com/?cid=2' };

  function live(places: unknown[]) {
    const apiFetch = jest.fn(async (url: string) => {
      if (String(url) !== PLACES_SEARCH_URL) throw new Error(`unexpected request to ${url}`);
      return { ok: true, status: 200, json: async () => ({ places }) } as unknown as Response;
    });
    const asked = serve(
      { env: { EXPO_PUBLIC_GOOGLE_PLACES_API_KEY: 'test-key' }, deps: { fetch: apiFetch as unknown as typeof fetch } },
      // The feed deals places only, so the first cards on screen are the ones under test.
      (real) => ({ feedPage: (req) => real.feedPage({ ...req, only: ['school'] }) }),
    );
    return { apiFetch, asked };
  }

  it('show the real rating and the distance from the city center', async () => {
    const { apiFetch } = live([RATED]);
    await saveState({ ...defaults, phase: 'app', city: 'Mendoza', goalIds: ['tango'] });
    await render('tabs');
    expect(apiFetch).toHaveBeenCalled();
    const text = screen();
    // The feed card: rating with its review count, and how far from the middle of Mendoza.
    expect(text).toContain('Near you · 2 km from the center');
    expect(text).toContain('4.6 (128)');
    expect(text).toContain('from Google Maps');
    expect(text).not.toMatch(/\(demo\)|demo data\)|undefined|NaN/);

    // Explore, and the detail sheet behind the tile.
    await press('Places');
    expect(tiles()).toEqual(['Place: Real Studio. Helps Dance tango']);
    await press('Place: Real Studio. Helps Dance tango');
    expect(screen()).toContain('Av. San Martín 100 · 2 km from the center');
    expect(screen()).toContain('4.6 rating on Google Maps, 128 reviews');
  });

  it('leave the labels out, cleanly, when the API has no rating or position', async () => {
    live([BARE]);
    await saveState({ ...defaults, phase: 'app', city: 'Mendoza', goalIds: ['tango'] });
    await render('tabs');
    await press('Places');
    await press('Place: New Salon. Helps Dance tango');
    const text = screen();
    expect(text).toContain('New Salon');
    expect(text).toContain('Calle Sarmiento 20');
    // "Near you", with no number after it, and no rating row anywhere.
    expect(text).toMatch(/(^|\n)Near you(\n|$)/);
    expect(text).not.toMatch(/\d\s*km|rating|\(demo\)|undefined|NaN| · \n| · $/);
  });

  it('show no distance in a city the app has no center for', async () => {
    live([RATED]);
    await saveState({ ...defaults, phase: 'app', city: 'Reykjavik', goalIds: ['tango'] });
    await render('tabs');
    const text = screen();
    expect(text).toContain('4.6 (128)');
    expect(text).not.toMatch(/\d\s*km/);
  });
});
