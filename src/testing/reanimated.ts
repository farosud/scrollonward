/**
 * A stand-in for react-native-reanimated in jest, for tests that render real
 * screens: animated components are the plain ones and animations do nothing.
 * (The library's own mock needs the native worklets runtime to load.)
 *
 *   jest.mock('react-native-reanimated', () => jest.requireActual('@/src/testing/reanimated').reanimatedMock());
 */
import { useRef } from 'react';
import { FlatList, Image, ScrollView, Text, View } from 'react-native';

export function reanimatedMock(): Record<string, unknown> {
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
  return new Proxy(known, { get: (target, key) => (key in target ? target[key as string] : inert) });
}
