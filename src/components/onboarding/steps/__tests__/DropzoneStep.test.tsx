/**
 * The drop step on the real screen, through the real registry: with AI off,
 * with AI on (a fake Supabase client stands in for the function), and with AI
 * on but failing. Chips must be the same with AI off and with AI failing.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupabaseClient } from '@supabase/supabase-js';
import React, { act } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot, type Root, type TestInstance } from 'test-renderer';

import { noopAnalytics } from '@/src/services/analytics/adapters';
import { resetServices, setServices } from '@/src/services/registry';
import { setSupabaseForTests } from '@/src/services/supabase/client';
import { AppProvider, HydrationGate, useApp } from '@/src/state/AppContext';

import { DropzoneStep } from '../DropzoneStep';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('react-native-reanimated', () => jest.requireActual('@/src/testing/reanimated').reanimatedMock());
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args) }));

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

type Reply = { data: unknown; error: unknown };
type Body = { op: string; locale: string; input?: { kind: string; text?: string; transcript?: string; url?: string } };

/** The toast lives in the onboarding shell, not in the step: this shows it. */
function Toast() {
  const { toast } = useApp();
  return toast ? <Text>{`toast: ${toast}`}</Text> : null;
}

let root: Root;
let fetchSpy: jest.SpyInstance;
const savedFlag = process.env.EXPO_PUBLIC_AI_ENABLED;

const tick = (ms = 50) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

async function render() {
  await act(async () =>
    root.render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <AppProvider>
          <HydrationGate>
            <DropzoneStep />
            <Toast />
          </HydrationGate>
        </AppProvider>
      </SafeAreaProvider>,
    ),
  );
  await tick();
  for (const view of root.container.queryAll((i) => typeof i.props.onLayout === 'function')) {
    await act(async () => view.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } } }));
  }
  await tick();
}

const words = (node: TestInstance) => node.children.filter((c) => typeof c === 'string').join('');
const screen = () => root.container.queryAll((i) => i.type === 'Text').map(words).join('\n');
const labels = (role?: string) =>
  root.container
    .queryAll((i) => typeof i.props.accessibilityLabel === 'string' && (!role || i.props.accessibilityRole === role))
    .map((i) => i.props.accessibilityLabel as string);
/** What is on the board: each tile is an image named after its goal. */
const board = () => labels('image').sort();
/** The goal chips on screen, in order. */
const chips = () => labels('radio');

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

/** Turns AI on, with a fake Supabase client whose `ai` function answers as `reply` says. */
function aiOn(reply: (body: Body) => Reply) {
  const asked: Body[] = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }), signInAnonymously: async () => ({ data: { session: null }, error: new Error('unused') }) },
    functions: {
      invoke: async (_name: string, options: { body: Body }) => {
        asked.push(options.body);
        return reply(options.body);
      },
    },
  };
  process.env.EXPO_PUBLIC_AI_ENABLED = '1';
  setSupabaseForTests(client as unknown as SupabaseClient);
  resetServices();
  setServices({ analytics: noopAnalytics });
  return asked;
}

const goals = (...list: unknown[]): Reply => ({ data: { goals: list }, error: null });

/** The three drops of the demo, and what each left on screen. */
async function dropAll() {
  const seen: Record<string, unknown> = {};
  await press('Text');
  await press('Use sample text');
  await press('Add', 600);
  seen.afterText = board();
  await press('Link');
  await press('Paste sample', 2500);
  seen.linkChips = chips();
  seen.linkScreen = screen();
  await press('Confirm: dance tango');
  seen.afterLink = board();
  await press('Voice');
  await press('Record voice', 2000);
  seen.voiceChips = chips();
  seen.afterVoice = board();
  return seen;
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  delete process.env.EXPO_PUBLIC_AI_ENABLED;
  setSupabaseForTests(undefined);
  resetServices();
  setServices({ analytics: noopAnalytics });
  fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new Error('no network in tests');
  });
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  if (savedFlag === undefined) delete process.env.EXPO_PUBLIC_AI_ENABLED;
  else process.env.EXPO_PUBLIC_AI_ENABLED = savedFlag;
  setSupabaseForTests(undefined);
  resetServices();
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
  jest.useRealTimers();
});

describe('drops with AI off', () => {
  it('still yield the chips and the board of the demo', async () => {
    await render();
    const seen = await dropAll();
    expect(seen.afterText).toEqual(['Run a 10k']);
    // The sample reel (tango at a milonga, live bandoneon) reads as tango first: picked, with the runner-up beside it.
    expect(seen.linkChips).toEqual(['Dance tango', 'Learn bandoneon basics']);
    expect(seen.linkScreen).toContain('We think this is');
    expect(seen.afterLink).toEqual(['Dance tango', 'Run a 10k']);
    expect(seen.voiceChips).toEqual(['Meditate every morning']);
    expect(seen.afterVoice).toEqual(['Dance tango', 'Meditate every morning', 'Run a 10k']);
    expect(screen()).toContain('“Something calm in the mornings, maybe meditation”');
  });

  it('ask instead of guessing when the words point nowhere', async () => {
    await render();
    await press('Text');
    const input = root.container.queryAll((i) => i.props.placeholder === 'I want to...')[0];
    await act(async () => input.props.onChangeText('zzzz qqqq'));
    await press('Add', 600);
    expect(board()).toEqual([]);
    expect(screen()).toContain('toast: Nothing in those words points to a goal yet.');
  });
});

describe('drops with AI on', () => {
  it('use the model\'s goals, asked for through the function in the user\'s language', async () => {
    const asked = aiOn((body) =>
      body.input?.kind === 'link'
        ? goals({ kind: 'taxonomy', goalId: 'visit-paris', confidence: 0.9, reason: 'A walk by the Seine.' }, { kind: 'taxonomy', goalId: 'learn-french', confidence: 0.5, reason: '' })
        : goals({ kind: 'taxonomy', goalId: 'learn-french', confidence: 0.92, reason: 'It says French.' }),
    );
    await AsyncStorage.setItem('scrollonward:v1', JSON.stringify({ version: 1, state: { languages: ['Spanish'] } }));
    await render();

    await press('Text');
    await press('Use sample text');
    await press('Add', 600);
    expect(board()).toEqual(['Learn French']);
    expect(asked[0]).toMatchObject({ op: 'guessGoals', input: { kind: 'text', text: 'I want to feel strong and run 10k without stopping' } });

    await press('Link');
    await press('Paste sample', 2500);
    // The model's reading of the link, mapped to the demo goals, best first.
    expect(chips()).toEqual(['Visit Paris', 'Learn French']);
    expect(screen()).toContain('We think this is');
    await press('Confirm: visit paris');
    expect(board()).toEqual(['Learn French', 'Visit Paris']);
    expect(asked[1]).toMatchObject({ op: 'guessGoals', input: { kind: 'link' } });
    expect(asked.map((b) => b.locale)).toEqual([asked[0].locale, asked[0].locale]);
  });

  it('show a custom goal as a chip by name, and let the user pick the closest', async () => {
    aiOn(() => goals({ kind: 'custom', label: 'Learn the ukulele', confidence: 0.85, reason: 'It is a ukulele lesson.' }, { kind: 'taxonomy', goalId: 'learn-guitar', confidence: 0.3, reason: '' }));
    await render();
    await press('Link');
    await press('Paste sample', 2500);
    expect(screen()).toContain('What do you want from this?');
    expect(screen()).toContain('Reads as “Learn the ukulele”. No demo cards for that goal yet, so pick the closest.');
    expect(labels()).toContain('Your goal: Learn the ukulele');
    // The custom chip, then every demo goal to choose from. Nothing is picked for the user.
    expect(chips()[0]).toBe('Learn the ukulele');
    expect(chips()).toHaveLength(11);
    expect(screen()).toContain('Pick a goal');
    expect(board()).toEqual([]);
    await press('Learn bandoneon basics');
    await press('Confirm: learn bandoneon basics');
    expect(board()).toEqual(['Learn bandoneon basics']);
  });

  it('say what a custom goal reads as when it comes from text', async () => {
    aiOn(() => goals({ kind: 'custom', label: 'Learn the ukulele', confidence: 0.85, reason: '' }));
    await render();
    await press('Text');
    await press('Use sample text');
    await press('Add', 600);
    expect(board()).toEqual([]);
    expect(screen()).toContain('toast: Reads as “Learn the ukulele”. No demo cards for that goal yet.');
  });

  it('yield exactly the chips of AI off when the function fails', async () => {
    await render();
    const off = await dropAll();
    await act(async () => root.unmount());
    await AsyncStorage.clear();

    for (const reply of [(): Reply => ({ data: null, error: { context: { status: 500 } } }), (): Reply => ({ data: { goals: 'not a list' }, error: null }), (): Reply => ({ data: '<html>', error: null })]) {
      const asked = aiOn(reply);
      root = createRoot();
      await render();
      expect(await dropAll()).toEqual(off);
      // It did try the function; the person just never noticed.
      expect(asked.length).toBeGreaterThan(0);
      await act(async () => root.unmount());
      await AsyncStorage.clear();
    }
    root = createRoot();
  });
});
