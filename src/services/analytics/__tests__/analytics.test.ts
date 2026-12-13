import AsyncStorage from '@react-native-async-storage/async-storage';

import { resetServices, setServices } from '@/src/services/registry';

import { createAnalytics, createConsoleAnalytics, createMemoryAnalytics, noopAnalytics } from '../adapters';
import { EVENT_NAMES, goalBucket } from '../events';
import { ANALYTICS_KEY, clearAnonymousId, getAnonymousId, newAnonymousId, traitsFor, type IdStorage } from '../identity';
import { createPostHogAnalytics, type PostHogLike } from '../posthog';
import { MAX_PROP_LENGTH, sanitizeProps, screenName } from '../sanitize';
import { firstTime, identifyUser, resetAnalytics, resetFirstTimes, track, trackScreen } from '../track';
import type { AnalyticsService } from '../types';

const globals = globalThis as unknown as { __DEV__: boolean };

function memoryStorage(): IdStorage & { data: Map<string, string>; writes: number } {
  const data = new Map<string, string>();
  const storage = {
    data,
    writes: 0,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      storage.writes += 1;
      data.set(key, value);
    },
    removeItem: async (key: string) => void data.delete(key),
  };
  return storage;
}

afterEach(() => {
  resetServices();
  resetFirstTimes();
});

describe('the event catalogue', () => {
  it('lists every event once, in snake_case', () => {
    expect(new Set(EVENT_NAMES).size).toBe(EVENT_NAMES.length);
    for (const name of EVENT_NAMES) expect(name).toMatch(/^[a-z]+(_[a-z]+)+$/);
  });

  it('has the events of the funnel', () => {
    expect(EVENT_NAMES).toEqual(
      expect.arrayContaining([
        'onboarding_step_viewed',
        'onboarding_step_completed',
        'onboarding_step_skipped',
        'onboarding_completed',
        'link_unfurled',
        'goal_added',
        'paywall_shown',
        'paywall_closed',
        'plan_selected',
        'trial_started',
        'purchase_completed',
        'purchase_failed',
        'purchase_cancelled',
        'restore_started',
        'restore_completed',
        'gate_shown',
        'feed_card_seen',
        'card_saved',
        'card_unsaved',
        'card_liked',
        'card_planned',
        'card_less',
        'selfie_started',
        'selfie_photo_added',
        'selfie_generated',
        'selfie_failed',
        'selfie_skipped',
        'selfie_deleted',
      ]),
    );
    expect(EVENT_NAMES).toHaveLength(28);
  });

  it('rejects a wrong event name or prop at compile time', () => {
    const analytics = createMemoryAnalytics();
    analytics.capture('plan_selected', { plan: 'annual' });
    analytics.capture('onboarding_completed');
    // @ts-expect-error not an event of the catalogue
    analytics.capture('plan_picked', { plan: 'annual' });
    // @ts-expect-error not a prop of this event
    analytics.capture('plan_selected', { plan: 'annual', email: 'me@example.com' });
    // @ts-expect-error the prop is required
    analytics.capture('plan_selected');
    // @ts-expect-error not a plan
    analytics.capture('plan_selected', { plan: 'lifetime' });
    // @ts-expect-error the same holds for the helper screens use
    track('gate_shown', { feature: 'explore' });
    // The types are the guard: at run time the adapter takes what it is given.
    expect(analytics.events()).toHaveLength(6);
  });

  it('buckets the number of goals', () => {
    expect([0, 1, 2, 3, 4, 6, 7, 40].map(goalBucket)).toEqual(['0', '1', '2-3', '2-3', '4-6', '4-6', '7+', '7+']);
    expect(goalBucket(-1)).toBe('0');
    expect(goalBucket(Number.NaN)).toBe('0');
  });
});

describe('sanitizeProps', () => {
  it('keeps flat strings, numbers and booleans', () => {
    expect(sanitizeProps({ plan: 'annual', price: 59.99, restored: false, position: 0 })).toEqual({ plan: 'annual', price: 59.99, restored: false, position: 0 });
  });

  it('drops everything that is not a flat primitive', () => {
    expect(
      sanitizeProps({
        ok: 'yes',
        nested: { a: 1 },
        list: ['a'],
        nothing: null,
        missing: undefined,
        fn: () => 1,
        nan: Number.NaN,
        inf: Number.POSITIVE_INFINITY,
        when: new Date(0),
      }),
    ).toEqual({ ok: 'yes' });
  });

  it('drops what could be personal: long text, links and email addresses', () => {
    expect(
      sanitizeProps({
        goal_id: 'tango',
        why: 'I want to dance at my sister’s wedding next spring and not feel shy about it at all',
        url: 'https://www.instagram.com/reel/C8xYz/',
        site: 'www.example.com/me',
        email: 'ana@example.com',
        mention: 'write to ana@example.com',
      }),
    ).toEqual({ goal_id: 'tango' });
    expect(sanitizeProps({ a: 'x'.repeat(MAX_PROP_LENGTH) })).toEqual({ a: 'x'.repeat(MAX_PROP_LENGTH) });
    expect(sanitizeProps({ a: 'x'.repeat(MAX_PROP_LENGTH + 1) })).toEqual({});
  });

  it('answers an empty object for anything that is not one', () => {
    for (const junk of [undefined, null, 'text', 3, ['a'], true]) expect(sanitizeProps(junk)).toEqual({});
  });
});

describe('screenName', () => {
  it('names a route without anything that could be an id', () => {
    expect(screenName('/')).toBe('home');
    expect(screenName('')).toBe('home');
    expect(screenName(null)).toBe('home');
    expect(screenName('/feed')).toBe('feed');
    expect(screenName('/(tabs)/explore')).toBe('explore');
    expect(screenName('/paywall?source=gate&from=feed')).toBe('paywall');
    expect(screenName('/goal/8f3a91c2')).toBe('goal/:id');
    expect(screenName('/u/Ana%20Perez#top')).toBe('u/:id');
  });
});

describe('the memory adapter', () => {
  it('keeps what it is told, in order, already sanitized', () => {
    const analytics = createMemoryAnalytics();
    analytics.identify('anon_1', { region: 'AR', goal_count: '2-3' });
    analytics.screen('feed');
    analytics.capture('plan_selected', { plan: 'monthly' });
    analytics.capture('restore_completed', { restored: true });
    analytics.capture('onboarding_completed');
    analytics.reset();

    expect(analytics.calls).toEqual([
      { type: 'identify', distinctId: 'anon_1', traits: { region: 'AR', goal_count: '2-3' } },
      { type: 'screen', name: 'feed', props: {} },
      { type: 'capture', event: 'plan_selected', props: { plan: 'monthly' } },
      { type: 'capture', event: 'restore_completed', props: { restored: true } },
      { type: 'capture', event: 'onboarding_completed', props: {} },
      { type: 'reset' },
    ]);
    expect(analytics.events()).toEqual(['plan_selected', 'restore_completed', 'onboarding_completed']);
    expect(analytics.propsOf('plan_selected')).toEqual([{ plan: 'monthly' }]);
    expect(analytics.propsOf('gate_shown')).toEqual([]);

    analytics.clear();
    expect(analytics.calls).toEqual([]);
  });

  it('never keeps personal data a caller slipped past the types', () => {
    const analytics = createMemoryAnalytics();
    const loose = analytics as unknown as { capture(event: string, props: Record<string, unknown>): void };
    loose.capture('goal_added', { goal_id: 'tango', url: 'https://example.com/a', who: { name: 'Ana' } });
    expect(analytics.propsOf('goal_added')).toEqual([{ goal_id: 'tango' }]);
  });
});

describe('the console adapter', () => {
  const dev = globals.__DEV__;
  afterEach(() => {
    globals.__DEV__ = dev;
  });

  it('prints "[analytics]" lines in development', () => {
    globals.__DEV__ = true;
    const log = jest.fn();
    const analytics = createConsoleAnalytics(log);
    analytics.identify('anon_1', { region: 'US' });
    analytics.capture('plan_selected', { plan: 'annual' });
    analytics.screen('feed');
    analytics.reset();
    expect(log.mock.calls).toEqual([
      ['[analytics]', 'identify', 'anon_1', { region: 'US' }],
      ['[analytics]', 'plan_selected', { plan: 'annual' }],
      ['[analytics]', 'screen', 'feed', {}],
      ['[analytics]', 'reset'],
    ]);
  });

  it('is silent outside development', () => {
    globals.__DEV__ = false;
    const log = jest.fn();
    const analytics = createConsoleAnalytics(log);
    analytics.identify('anon_1', { region: 'US' });
    analytics.capture('plan_selected', { plan: 'annual' });
    analytics.screen('feed');
    analytics.reset();
    expect(log).not.toHaveBeenCalled();
  });

  it('logs to the console by default, and only there', () => {
    globals.__DEV__ = true;
    const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    createConsoleAnalytics().capture('onboarding_completed');
    expect(spy).toHaveBeenCalledWith('[analytics]', 'onboarding_completed', {});
    spy.mockRestore();
  });
});

describe('createAnalytics', () => {
  it('follows EXPO_PUBLIC_ANALYTICS: off, console, or the default for the build', () => {
    expect(createAnalytics('off', true)).toBe(noopAnalytics);
    expect(createAnalytics(' OFF ', true)).toBe(noopAnalytics);
    expect(createAnalytics(undefined, false)).toBe(noopAnalytics);
    expect(createAnalytics('default', false)).toBe(noopAnalytics);
    expect(createAnalytics('anything', false)).toBe(noopAnalytics);
    expect(createAnalytics('console', false)).not.toBe(noopAnalytics);
    expect(createAnalytics(undefined, true)).not.toBe(noopAnalytics);
    expect(createAnalytics('default', true)).not.toBe(noopAnalytics);
  });

  it('the no-op takes every call and does nothing', () => {
    expect(() => {
      noopAnalytics.identify('anon_1', { region: 'US' });
      noopAnalytics.capture('plan_selected', { plan: 'annual' });
      noopAnalytics.screen('feed');
      noopAnalytics.reset();
    }).not.toThrow();
    expect(noopAnalytics.flush).toBeUndefined();
  });
});

describe('the PostHog adapter', () => {
  function fakeClient() {
    const calls: unknown[][] = [];
    const client: PostHogLike = {
      identify: (...args) => void calls.push(['identify', ...args]),
      capture: (...args) => void calls.push(['capture', ...args]),
      screen: (...args) => void calls.push(['screen', ...args]),
      reset: () => void calls.push(['reset']),
      flush: async () => void calls.push(['flush']),
    };
    return { client, calls };
  }

  it("passes every call to the client's own methods", async () => {
    const { client, calls } = fakeClient();
    const analytics = createPostHogAnalytics(client);
    analytics.identify('anon_1', { region: 'AR', plan_status: 'trial' });
    analytics.capture('trial_started', { plan: 'annual', trial_days: 7, region: 'AR', price: 29.99 });
    analytics.capture('onboarding_completed');
    analytics.screen('feed');
    analytics.reset();
    await analytics.flush?.();
    expect(calls).toEqual([
      ['identify', 'anon_1', { region: 'AR', plan_status: 'trial' }],
      ['capture', 'trial_started', { plan: 'annual', trial_days: 7, region: 'AR', price: 29.99 }],
      ['capture', 'onboarding_completed', {}],
      ['screen', 'feed', {}],
      ['reset'],
      ['flush'],
    ]);
  });

  it('sanitizes what it sends', () => {
    const { client, calls } = fakeClient();
    const loose = createPostHogAnalytics(client) as unknown as { capture(event: string, props: Record<string, unknown>): void };
    loose.capture('goal_added', { goal_id: 'run', email: 'ana@example.com', nested: {} });
    expect(calls).toEqual([['capture', 'goal_added', { goal_id: 'run' }]]);
  });
});

describe('the anonymous id', () => {
  it('is random, and says nothing about anyone', () => {
    const id = newAnonymousId();
    expect(id).toMatch(/^anon_[a-z0-9]{24}$/);
    expect(newAnonymousId()).not.toBe(id);
    expect(newAnonymousId(() => 0)).toBe(`anon_${'0'.repeat(24)}`);
    expect(newAnonymousId(() => 0.999999999)).toMatch(/^anon_[a-z0-9]{24}$/);
  });

  it('is made once, stored, and the same on every later start', async () => {
    const storage = memoryStorage();
    const first = await getAnonymousId(storage);
    expect(first).toMatch(/^anon_[a-z0-9]{24}$/);
    expect(JSON.parse(storage.data.get(ANALYTICS_KEY)!)).toEqual({ id: first });

    expect(await getAnonymousId(storage)).toBe(first);
    expect(await getAnonymousId(storage)).toBe(first);
    expect(storage.writes).toBe(1);
  });

  it('gives two callers at startup the same id', async () => {
    const storage = memoryStorage();
    const [a, b, c] = await Promise.all([getAnonymousId(storage), getAnonymousId(storage), getAnonymousId(storage)]);
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(storage.writes).toBe(1);
  });

  it('replaces a stored value that is not an id', async () => {
    for (const junk of ['{broken', JSON.stringify({ id: 'ana@example.com' }), JSON.stringify({ id: 7 }), 'null']) {
      const storage = memoryStorage();
      storage.data.set(ANALYTICS_KEY, junk);
      const id = await getAnonymousId(storage);
      expect(id).toMatch(/^anon_[a-z0-9]{24}$/);
      expect(JSON.parse(storage.data.get(ANALYTICS_KEY)!)).toEqual({ id });
    }
  });

  it('is a new one after it is cleared', async () => {
    const storage = memoryStorage();
    const first = await getAnonymousId(storage);
    await clearAnonymousId(storage);
    expect(storage.data.has(ANALYTICS_KEY)).toBe(false);
    expect(await getAnonymousId(storage)).not.toBe(first);
  });

  it('never throws when storage is not there', async () => {
    const broken: IdStorage = {
      getItem: async () => {
        throw new Error('disk');
      },
      setItem: async () => {
        throw new Error('disk');
      },
      removeItem: async () => {
        throw new Error('disk');
      },
    };
    await expect(getAnonymousId(broken)).resolves.toMatch(/^anon_/);
    await expect(clearAnonymousId(broken)).resolves.toBeUndefined();
  });

  it('lives in AsyncStorage under its own key by default', async () => {
    await AsyncStorage.clear();
    const id = await getAnonymousId();
    expect(JSON.parse((await AsyncStorage.getItem(ANALYTICS_KEY))!)).toEqual({ id });
    expect(ANALYTICS_KEY).toBe('scrollonward:analytics:v1');
    await clearAnonymousId();
    expect(await AsyncStorage.getItem(ANALYTICS_KEY)).toBeNull();
  });
});

describe('traits', () => {
  const NOW = Date.parse('2026-12-13T12:00:00.000Z');

  it('are four coarse buckets', () => {
    expect(traitsFor({ region: 'AR', languages: ['Spanish', 'English'], subscription: { status: 'none' }, goalIds: ['a', 'b', 'c'] }, NOW)).toEqual({
      region: 'AR',
      locale: 'es',
      plan_status: 'none',
      goal_count: '2-3',
    });
    expect(traitsFor({ region: 'US', languages: [], subscription: { status: 'expired', planId: 'annual', expiredAt: '2026-12-01T00:00:00.000Z' }, goalIds: [] }, NOW)).toEqual({
      region: 'US',
      locale: 'en',
      plan_status: 'expired',
      goal_count: '0',
    });
  });

  it('read a trial that ran out as the active plan it became', () => {
    const subscription = { status: 'trial', planId: 'annual', startedAt: '2026-12-01T12:00:00.000Z', trialEndsAt: '2026-12-08T12:00:00.000Z' } as const;
    expect(traitsFor({ region: 'US', languages: ['English'], subscription, goalIds: ['a'] }, NOW).plan_status).toBe('active');
    expect(traitsFor({ region: 'US', languages: ['English'], subscription, goalIds: ['a'] }, Date.parse('2026-12-02T00:00:00.000Z')).plan_status).toBe('trial');
  });
});

describe('the track helper', () => {
  it('sends through the analytics service of the registry', () => {
    const analytics = createMemoryAnalytics();
    setServices({ analytics });
    identifyUser('anon_1', { region: 'US' });
    trackScreen('feed');
    track('gate_shown', { feature: 'plan' });
    track('restore_started');
    expect(analytics.calls).toEqual([
      { type: 'identify', distinctId: 'anon_1', traits: { region: 'US' } },
      { type: 'screen', name: 'feed', props: {} },
      { type: 'capture', event: 'gate_shown', props: { feature: 'plan' } },
      { type: 'capture', event: 'restore_started', props: {} },
    ]);
  });

  it('never throws, whatever the adapter does', () => {
    const boom = () => {
      throw new Error('analytics is down');
    };
    setServices({ analytics: { identify: boom, capture: boom, screen: boom, reset: boom } });
    expect(() => {
      identifyUser('anon_1');
      trackScreen('feed');
      track('restore_started');
      resetAnalytics();
    }).not.toThrow();

    // Even an adapter that is missing its methods costs an event, not a screen.
    setServices({ analytics: {} as AnalyticsService });
    expect(() => {
      track('restore_started');
      trackScreen('feed');
      resetAnalytics();
    }).not.toThrow();
  });

  it('counts a thing once per run, until a reset', () => {
    const analytics = createMemoryAnalytics();
    setServices({ analytics });
    expect(firstTime('feed_card_seen:a')).toBe(true);
    expect(firstTime('feed_card_seen:a')).toBe(false);
    expect(firstTime('feed_card_seen:b')).toBe(true);

    resetAnalytics();
    expect(analytics.calls).toEqual([{ type: 'reset' }]);
    expect(firstTime('feed_card_seen:a')).toBe(true);
  });
});
