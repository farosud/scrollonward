/**
 * A stand-in for react-native-reanimated in jest, for tests that render real
 * screens: animated components are the plain ones and animations do nothing.
 * (The library's own mock needs the native worklets runtime to load.)
 *
 *   jest.mock('react-native-reanimated', () => jest.requireActual('@/src/testing/reanimated').reanimatedMock());
 *
 * With `{ scroll: true }` the scroll plumbing is live: a scroll handler gets
 * the event, shared values can be written, and `useAnimatedReaction` runs when
 * one changes. That is what a test needs to move the feed to its next card.
 */
import { useEffect, useRef } from 'react';
import { FlatList, Image, ScrollView, Text, View } from 'react-native';

export function reanimatedMock(options: { scroll?: boolean } = {}): Record<string, unknown> {
  // FadeIn.duration(300), withTiming(1), Easing.out(Easing.quad): a value that can be read, called and chained.
  const inert: unknown = new Proxy(function inert() {}, {
    get: (_target, key) => (key === 'then' ? undefined : inert),
    apply: () => inert,
  });
  const same = <T,>(component: T) => component;
  const known: Record<string, unknown> = {
    __esModule: true,
    default: { View, Text, Image, ScrollView, FlatList, createAnimatedComponent: same },
    createAnimatedComponent: same,
    useSharedValue: <T,>(value: T) => useRef({ value, get: () => value, set: () => undefined }).current,
    useAnimatedStyle: () => ({}),
    useAnimatedProps: () => ({}),
    useAnimatedRef: () => ({ current: null }),
    useAnimatedReaction: () => undefined,
    useAnimatedScrollHandler: () => () => undefined,
  };
  if (options.scroll) Object.assign(known, liveScroll());
  return new Proxy(known, { get: (target, key) => (key in target ? target[key as string] : inert) });
}

/** Shared values that hold what is written to them, and reactions that hear about it. */
function liveScroll(): Record<string, unknown> {
  const reactions = new Set<() => void>();
  const changed = () => {
    for (const run of [...reactions]) run();
  };
  function useSharedValue<T>(initial: T) {
    return useRef({
      value: initial,
      get() {
        return this.value;
      },
      set(next: T) {
        this.value = next;
        changed();
      },
    }).current;
  }
  function useAnimatedScrollHandler(handler: (event: unknown) => void) {
    const latest = useRef(handler);
    useEffect(() => {
      latest.current = handler;
    });
    return useRef((event: { nativeEvent?: unknown }) => {
      latest.current(event?.nativeEvent ?? event);
      changed();
    }).current;
  }
  function useAnimatedReaction<T>(prepare: () => T, react: (value: T, previous: T | null) => void, deps: unknown[] = []) {
    const previous = useRef<T | null>(null);
    useEffect(() => {
      const run = () => {
        const value = prepare();
        if (Object.is(value, previous.current)) return;
        const before = previous.current;
        previous.current = value;
        react(value, before);
      };
      run();
      reactions.add(run);
      return () => void reactions.delete(run);
      // The deps are the caller's, as with the real hook.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps);
  }
  return { useSharedValue, useAnimatedScrollHandler, useAnimatedReaction };
}
