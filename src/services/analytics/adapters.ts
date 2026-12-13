/** The adapters that send nothing anywhere: console (development), no-op (production default) and memory (tests). */
import type { AnalyticsTraits, FlatProps } from './events';
import { sanitizeProps } from './sanitize';
import type { AnalyticsService } from './types';

/** Sends nothing and keeps nothing. */
export const noopAnalytics: AnalyticsService = {
  identify() {},
  capture() {},
  screen() {},
  reset() {},
};

/**
 * Prints "[analytics]" lines, in development only: outside `__DEV__` it is as
 * quiet as the no-op. Never sends anything anywhere.
 */
export function createConsoleAnalytics(log: (...args: unknown[]) => void = console.log): AnalyticsService {
  const say = (...args: unknown[]) => {
    if (__DEV__) log('[analytics]', ...args);
  };
  return {
    identify: (distinctId, traits) => say('identify', distinctId, sanitizeProps(traits)),
    capture: (event, ...args) => say(event, sanitizeProps(args[0])),
    screen: (name, props) => say('screen', name, sanitizeProps(props)),
    reset: () => say('reset'),
  };
}

export type RecordedCall =
  | { type: 'identify'; distinctId: string; traits: FlatProps }
  | { type: 'capture'; event: string; props: FlatProps }
  | { type: 'screen'; name: string; props: FlatProps }
  | { type: 'reset' };

export type MemoryAnalytics = AnalyticsService & {
  /** Everything that was asked of it, in order. */
  calls: RecordedCall[];
  /** The names of the captured events, in order. */
  events(): string[];
  /** The props of every capture of one event. */
  propsOf(event: string): FlatProps[];
  clear(): void;
};

/** Keeps what it is told, for tests. */
export function createMemoryAnalytics(): MemoryAnalytics {
  const calls: RecordedCall[] = [];
  return {
    calls,
    identify: (distinctId, traits?: AnalyticsTraits) => void calls.push({ type: 'identify', distinctId, traits: sanitizeProps(traits) }),
    capture: (event, ...args) => void calls.push({ type: 'capture', event, props: sanitizeProps(args[0]) }),
    screen: (name, props) => void calls.push({ type: 'screen', name, props: sanitizeProps(props) }),
    reset: () => void calls.push({ type: 'reset' }),
    events: () => calls.flatMap((c) => (c.type === 'capture' ? [c.event] : [])),
    propsOf: (event) => calls.flatMap((c) => (c.type === 'capture' && c.event === event ? [c.props] : [])),
    clear: () => void (calls.length = 0),
  };
}

export type AnalyticsMode = 'console' | 'off';

/**
 * EXPO_PUBLIC_ANALYTICS, as the registry read it: "console" logs, "off" sends
 * nothing, and anything else is the default: console in development, nothing
 * in a production build.
 */
export function createAnalytics(mode: string | undefined, dev: boolean): AnalyticsService {
  const wanted = (mode ?? '').trim().toLowerCase();
  if (wanted === 'off') return noopAnalytics;
  if (wanted === 'console') return createConsoleAnalytics();
  return dev ? createConsoleAnalytics() : noopAnalytics;
}
