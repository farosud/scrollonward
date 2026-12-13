/**
 * Who the events belong to: one anonymous id per install, kept under its own
 * storage key. It is random, says nothing about the person or the device, and
 * "Reset demo" throws it away.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { resolveSubscription, type SubscriptionState } from '@/src/domain/subscription';
import type { Region } from '@/src/types';

import { goalBucket, type AnalyticsTraits } from './events';

export const ANALYTICS_KEY = 'scrollonward:analytics:v1';

export type IdStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** "anon_" and 24 characters of base 36. No crypto module: this is a label, not a secret. */
export function newAnonymousId(random: () => number = Math.random): string {
  let out = '';
  while (out.length < 24) out += Math.floor(random() * 36 ** 6).toString(36).padStart(6, '0');
  return `anon_${out.slice(0, 24)}`;
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && /^anon_[a-z0-9]{24}$/.test(value);
}

/** One read at a time, so two callers at startup cannot each make an id. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * The stored id, or a new one that is stored before it is returned. Never
 * throws: if storage is not available the id lasts for this call only.
 */
export function getAnonymousId(storage: IdStorage = AsyncStorage, random?: () => number): Promise<string> {
  const next = queue.then(async () => {
    try {
      const raw = await storage.getItem(ANALYTICS_KEY);
      const stored = raw ? (JSON.parse(raw) as { id?: unknown } | null) : null;
      if (stored && isId(stored.id)) return stored.id;
    } catch {
      // Unreadable: a new id replaces it.
    }
    const id = newAnonymousId(random);
    await storage.setItem(ANALYTICS_KEY, JSON.stringify({ id })).catch(() => undefined);
    return id;
  });
  queue = next.catch(() => undefined);
  return next;
}

export function clearAnonymousId(storage: IdStorage = AsyncStorage): Promise<void> {
  const next = queue.then(() => storage.removeItem(ANALYTICS_KEY).catch(() => undefined));
  queue = next;
  return next;
}

/** The traits sent with `identify`: four coarse buckets. Never the name, the city or anything typed. */
export function traitsFor(
  state: { region: Region; languages: readonly string[]; subscription: SubscriptionState; goalIds: readonly unknown[] },
  now: number = Date.now(),
): AnalyticsTraits {
  const first = (state.languages[0] ?? '').trim().toLowerCase();
  return {
    region: state.region,
    locale: first === 'spanish' || first === 'español' || first === 'espanol' ? 'es' : 'en',
    plan_status: resolveSubscription(state.subscription, now).status,
    goal_count: goalBucket(state.goalIds.length),
  };
}
