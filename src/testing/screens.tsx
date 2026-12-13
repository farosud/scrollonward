/**
 * A small harness for tests that render real screens with `test-renderer`, the
 * way `src/engine/__tests__/goals-flow.test.tsx` does: the app's provider and
 * its stored state, fake timers, layout fired by hand, and things found and
 * pressed by what a person would read or hear.
 *
 * The test file still does its own `jest.mock` calls (expo-router,
 * react-native-reanimated, react-native-worklets): those are hoisted per file.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { act } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot, type Root, type TestInstance } from 'test-renderer';

import { AppProvider, HydrationGate } from '@/src/state/AppContext';
import type { Persisted } from '@/src/state/schema';
import { STORAGE_KEY } from '@/src/state/storage';

export const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

/** The state as it is saved on the device right now (after the debounced write: `tick(300)` first). */
export async function storedState(): Promise<Persisted> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) throw new Error('Nothing is stored yet.');
  return (JSON.parse(raw) as { state: Persisted }).state;
}

export type Harness = ReturnType<typeof createHarness>;

export function createHarness() {
  let root: Root = createRoot();

  const tick = (ms = 50) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });

  /** The test renderer measures nothing: every view that asks for its size gets a phone-sized box. */
  async function layout() {
    for (const view of root.container.queryAll((i) => typeof i.props.onLayout === 'function')) {
      await act(async () => view.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } }, persist() {} }));
    }
  }

  /** Renders under the app's provider, below the hydration gate, and lets the stored state load. */
  async function render(node: React.ReactNode) {
    await act(async () =>
      root.render(
        <SafeAreaProvider initialMetrics={METRICS}>
          <AppProvider>
            <HydrationGate>{node}</HydrationGate>
          </AppProvider>
        </SafeAreaProvider>,
      ),
    );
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

  /** Something to tap: by test id, by accessibility label, or by its text. */
  function find(name: string): TestInstance | null {
    const pressable = (i: TestInstance) => typeof i.props.onClick === 'function';
    const byId = root.container.queryAll((i) => i.props.testID === name && pressable(i));
    if (byId.length) return byId[0];
    const byLabel = root.container.queryAll((i) => i.props.accessibilityLabel === name && pressable(i));
    if (byLabel.length) return byLabel[0];
    // The same words may also sit in a caption: the one inside something pressable is the button.
    for (const text of root.container.queryAll((i) => i.type === 'Text' && words(i) === name)) {
      for (let node: TestInstance | null = text; node; node = node.parent) {
        if (pressable(node)) return node;
      }
    }
    return null;
  }

  function target(name: string): TestInstance {
    const node = find(name);
    if (!node) throw new Error(`Nothing to press called "${name}". On screen:\n${screen()}\n---\n${labels().join('\n')}`);
    return node;
  }

  /** Whether a pressable is there and not disabled. */
  const enabled = (name: string) => {
    const node = find(name);
    if (!node) return false;
    const state = node.props.accessibilityState as { disabled?: boolean } | undefined;
    return node.props.disabled !== true && node.props['aria-disabled'] !== true && state?.disabled !== true;
  };

  /** Whether anything with this test id is on screen. */
  const exists = (testID: string) => root.container.queryAll((i) => i.props.testID === testID).length > 0;

  async function press(name: string, wait = 50) {
    await act(async () => target(name).props.onClick({}));
    await tick(wait);
  }

  return {
    get root() {
      return root;
    },
    render,
    tick,
    layout,
    screen,
    labels,
    find,
    target,
    enabled,
    exists,
    press,
    async unmount() {
      await act(async () => root.unmount());
    },
    /** A new root, for a second "start of the app" in one test. */
    async restart() {
      await act(async () => root.unmount());
      root = createRoot();
    },
  };
}
