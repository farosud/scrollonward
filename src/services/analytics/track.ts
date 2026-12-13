/**
 * How screens send analytics: through these helpers and nothing else. This is
 * the one place that guards the UI from the analytics layer: every call is
 * wrapped, so an adapter that throws (or is missing a method) costs an event,
 * never a screen. The calls are synchronous and return nothing: nothing waits.
 */
import { getServices } from '../registry';

import type { AnalyticsTraits, CaptureArgs, EventName, FlatProps } from './events';

function quietly(send: () => void): void {
  try {
    send();
  } catch {
    // Analytics never reaches the user.
  }
}

/** Sends one catalogue event. */
export function track<E extends EventName>(event: E, ...args: CaptureArgs<E>): void {
  quietly(() => getServices().analytics.capture(event, ...args));
}

export function trackScreen(name: string, props?: FlatProps): void {
  quietly(() => getServices().analytics.screen(name, props));
}

export function identifyUser(distinctId: string, traits?: AnalyticsTraits): void {
  quietly(() => getServices().analytics.identify(distinctId, traits));
}

/** Forgets the identity and what was already counted once. */
export function resetAnalytics(): void {
  seen.clear();
  quietly(() => getServices().analytics.reset());
}

/** Things that count once per run of the app, like a feed card coming on screen. */
const seen = new Set<string>();

/** True the first time a key is seen in this run of the app, false after that. */
export function firstTime(key: string): boolean {
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}

export function resetFirstTimes(): void {
  seen.clear();
}
