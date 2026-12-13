/**
 * The stored subscription: the old `{ kind, plan, endsAt }` shape of schema
 * versions 0 and 1 becomes the domain's `SubscriptionState` (version 2), and
 * the provider keeps the stored copy in step with the store.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { act } from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

import { formatDay, type SubscriptionState } from '@/src/domain';
import { ANALYTICS_KEY } from '@/src/services/analytics/identity';
import { hasPlus } from '@/src/services/purchases/entitlement';
import { MOCK_STORE_KEY, createMockPurchases } from '@/src/services/purchases/mock';
import { packageForPlan } from '@/src/services/purchases/prices';
import { resetServices, setServices } from '@/src/services/registry';
import { givePlus } from '@/src/testing/purchases';

import { AppProvider, HydrationGate, useApp } from '../AppContext';
import { defaults, migrate, migrateSubscription } from '../schema';
import { LEGACY_KEY, SCHEMA_VERSION, STORAGE_KEY, loadState, saveState } from '../storage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 13, 15, 0);

describe('migrateSubscription', () => {
  it('converts an old trial: the end date is kept, the start worked back from it', () => {
    const state = migrateSubscription({ kind: 'trial', plan: 'annual', endsAt: 'Dec 20, 2026' });
    if (state.status !== 'trial') throw new Error(`Expected a trial, got ${state.status}.`);
    expect(state.planId).toBe('annual');
    expect(formatDay(state.trialEndsAt)).toBe('Dec 20, 2026');
    expect(formatDay(state.startedAt)).toBe('Dec 13, 2026');
    expect(Date.parse(state.trialEndsAt) - Date.parse(state.startedAt)).toBe(7 * DAY);
    // Noon, local time: the day reads the same in any time zone the device moves to within half a day.
    expect(new Date(state.trialEndsAt).getHours()).toBe(12);
  });

  it('converts the old monthly trial (3 days) and the win-back', () => {
    const monthly = migrateSubscription({ kind: 'trial', plan: 'monthly', endsAt: 'Dec 16, 2026' });
    expect(monthly).toMatchObject({ status: 'trial', planId: 'monthly' });
    if (monthly.status === 'trial') expect(Date.parse(monthly.trialEndsAt) - Date.parse(monthly.startedAt)).toBe(3 * DAY);
    expect(migrateSubscription({ kind: 'trial', plan: 'winback', endsAt: 'Jan 3, 2027' })).toMatchObject({ status: 'trial', planId: 'winback' });
  });

  it('converts an old active plan', () => {
    const state = migrateSubscription({ kind: 'active', plan: 'monthly', renewsAt: 'Jan 1, 2027' });
    if (state.status !== 'active') throw new Error(`Expected an active plan, got ${state.status}.`);
    expect(state.planId).toBe('monthly');
    expect(formatDay(state.renewsAt)).toBe('Jan 1, 2027');
    expect(Date.parse(state.renewsAt) - Date.parse(state.startedAt)).toBe(30 * DAY);

    const annual = migrateSubscription({ kind: 'active', plan: 'annual', renewsAt: 'Dec 13, 2027' });
    if (annual.status !== 'active') throw new Error('Expected an active plan.');
    expect(Date.parse(annual.renewsAt) - Date.parse(annual.startedAt)).toBe(365 * DAY);
  });

  it('reads the old "no plan" as none', () => {
    expect(migrateSubscription({ kind: 'none' })).toEqual({ status: 'none' });
  });

  it('leaves the new shape as it is', () => {
    const states: SubscriptionState[] = [
      { status: 'none' },
      { status: 'trial', planId: 'annual', startedAt: '2026-12-13T12:00:00.000Z', trialEndsAt: '2026-12-20T12:00:00.000Z' },
      { status: 'active', planId: 'monthly', startedAt: '2026-12-13T12:00:00.000Z', renewsAt: '2027-01-12T12:00:00.000Z' },
      { status: 'expired', planId: 'winback', expiredAt: '2026-12-01T12:00:00.000Z' },
    ];
    for (const state of states) expect(migrateSubscription(state)).toBe(state);
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a string', 'trial'],
    ['a number', 42],
    ['a list', [{ kind: 'trial' }]],
    ['an empty object', {}],
    ['a trial with no plan', { kind: 'trial', endsAt: 'Dec 20, 2026' }],
    ['a trial with no date', { kind: 'trial', plan: 'annual' }],
    ['a date that is not one', { kind: 'trial', plan: 'annual', endsAt: 'soon' }],
    ['a date in another format', { kind: 'trial', plan: 'annual', endsAt: '2026-12-20' }],
    ['a month that does not exist', { kind: 'trial', plan: 'annual', endsAt: 'Foo 20, 2026' }],
    ['a plan that does not exist', { kind: 'trial', plan: 'lifetime', endsAt: 'Dec 20, 2026' }],
    ['an active plan with no renewal', { kind: 'active', plan: 'annual' }],
    ['an unknown kind', { kind: 'paused', plan: 'annual', endsAt: 'Dec 20, 2026' }],
    ['half of the new shape', { status: 'trial', planId: 'annual' }],
    ['the new shape with a broken date', { status: 'active', planId: 'annual', startedAt: 'x', renewsAt: 'y' }],
    ['a status that does not exist', { status: 'lifetime', planId: 'annual' }],
  ])('falls back to "none" for %s', (_name, stored) => {
    expect(migrateSubscription(stored)).toEqual({ status: 'none' });
  });
});

describe('migrate, version 1 to 2', () => {
  // A document as version 1 wrote it.
  const v1 = {
    ...defaults,
    phase: 'app',
    name: 'Ana',
    goalIds: ['tango', 'run'],
    selfieShots: 2,
    selfieConsent: true,
    futureYouReady: true,
    subscription: { kind: 'trial', plan: 'annual', endsAt: 'Dec 20, 2026' },
  } as Record<string, unknown>;
  delete v1.futureYouGoals;

  it('converts the subscription and keeps everything else', () => {
    const state = migrate(v1, 1);
    expect(state).toMatchObject({ phase: 'app', name: 'Ana', goalIds: ['tango', 'run'], selfieShots: 2, selfieConsent: true, futureYouReady: true });
    expect(state.subscription).toMatchObject({ status: 'trial', planId: 'annual' });
    expect(JSON.stringify(state)).not.toMatch(/"kind"|endsAt|Dec 20/);
  });

  it('gives pictures made before their goals were stored the four they were', () => {
    expect(migrate(v1, 1).futureYouGoals).toEqual(['tango', 'paris', 'run', 'hike']);
    expect(migrate({ ...v1, futureYouReady: false }, 1).futureYouGoals).toEqual([]);
  });

  it('keeps only future-you goals it can draw, four at most, and none without pictures', () => {
    expect(migrate({ ...v1, futureYouGoals: ['run', 'retired-goal', 7, 'run', 'tango'] }, 2).futureYouGoals).toEqual(['run', 'tango']);
    expect(migrate({ ...v1, futureYouGoals: ['tango', 'paris', 'run', 'hike', 'calm', 'french'] }, 2).futureYouGoals).toHaveLength(4);
    expect(migrate({ ...v1, futureYouReady: false, futureYouGoals: ['run'] }, 2).futureYouGoals).toEqual([]);
  });

  it('keeps the photo count between 0 and 4', () => {
    expect(migrate({ ...v1, selfieShots: 9 }, 2).selfieShots).toBe(4);
    expect(migrate({ ...v1, selfieShots: -3 }, 2).selfieShots).toBe(0);
    expect(migrate({ ...v1, selfieShots: 2.6 }, 2).selfieShots).toBe(3);
    expect(migrate({ ...v1, selfieShots: Number.NaN }, 2).selfieShots).toBe(0);
  });

  it('turns a broken subscription into "none" without losing the rest', () => {
    for (const subscription of ['yes', 5, ['trial'], { kind: 'trial', plan: 'annual', endsAt: 12 }]) {
      const state = migrate({ ...v1, subscription }, 1);
      expect(state.subscription).toEqual({ status: 'none' });
      expect(state.name).toBe('Ana');
    }
    expect(migrate({ ...v1, subscription: undefined }, 1).subscription).toEqual({ status: 'none' });
  });

  it('loads a version 1 document from storage', async () => {
    await AsyncStorage.clear();
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, savedAt: 1, state: v1 }));
    const state = await loadState(migrate);
    expect(state.subscription).toMatchObject({ status: 'trial', planId: 'annual' });
    expect(state.futureYouGoals).toEqual(['tango', 'paris', 'run', 'hike']);
    expect(SCHEMA_VERSION).toBe(2);
    await AsyncStorage.clear();
  });
});

describe('the provider and the store', () => {
  let root: Root;
  let app: ReturnType<typeof useApp>;
  let onAppState: ((status: AppStateStatus) => void) | null;
  let listen: jest.SpyInstance;

  function Probe() {
    app = useApp();
    return <Text>{`${app.subscription.status}:${app.isPro ? 'plus' : 'free'}`}</Text>;
  }
  const tick = (ms = 50) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  async function start() {
    await act(async () =>
      root.render(
        <AppProvider>
          <HydrationGate>
            <Probe />
          </HydrationGate>
        </AppProvider>,
      ),
    );
    await tick();
  }
  const text = () => JSON.stringify(root.container.toJSON());
  const stored = async () => (JSON.parse((await AsyncStorage.getItem(STORAGE_KEY))!) as { version: number; state: typeof defaults });

  beforeEach(async () => {
    jest.useFakeTimers({ now: NOW });
    await AsyncStorage.clear();
    setServices({ purchases: createMockPurchases({ delayMs: 0 }) });
    onAppState = null;
    listen = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      onAppState = handler as (status: AppStateStatus) => void;
      return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
    });
    root = createRoot();
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    listen.mockRestore();
    resetServices();
    jest.useRealTimers();
  });

  it('starts free, and exposes one gate', async () => {
    await start();
    expect(text()).toContain('none:free');
    expect(app.isPro).toBe(false);
    expect(app.can('feed')).toBe(false);
    expect(app.can('plan')).toBe(false);
    for (const feature of ['board', 'drops', 'suggestions', 'explore', 'profile'] as const) expect(app.can(feature)).toBe(true);
  });

  it('picks up on start what the store holds, and saves it', async () => {
    await givePlus({ now: NOW });
    await start();
    expect(text()).toContain('trial:plus');
    expect(app.can('feed')).toBe(true);
    await tick(300);
    const saved = await stored();
    expect(saved.version).toBe(2);
    expect(saved.state.subscription).toMatchObject({ status: 'trial', planId: 'annual' });
  });

  it('shows the stored copy at once, before the store has answered', async () => {
    const subscription = await givePlus({ now: NOW });
    let answer: () => void = () => undefined;
    const store = createMockPurchases({ delayMs: 0 });
    setServices({
      purchases: {
        ...store,
        getCustomerInfo: () => new Promise((resolve) => (answer = () => void store.getCustomerInfo().then(resolve))),
      },
    });
    await saveState({ ...defaults, phase: 'app', subscription });
    await start();
    expect(text()).toContain('trial:plus');
    await act(async () => answer());
    await tick();
    expect(text()).toContain('trial:plus');
  });

  it('moves a stored trial on to the paid plan when its end has passed, even with no answer from the store', async () => {
    const subscription = await givePlus({ now: NOW - 30 * DAY });
    setServices({
      purchases: {
        ...createMockPurchases({ delayMs: 0 }),
        getCustomerInfo: async () => {
          throw new Error('offline');
        },
      },
    });
    await saveState({ ...defaults, phase: 'app', subscription });
    await start();
    expect(text()).toContain('active:plus');
  });

  describe('a demo plan from a build older than the mock store', () => {
    // Those builds kept the purchase in the app's state and wrote nothing under the store's key.
    const saveV1 = (subscription: unknown) =>
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, savedAt: 1, state: { ...defaults, phase: 'app', subscription } }));
    const restart = async () => {
      await act(async () => root.unmount());
      root = createRoot();
      await start();
    };

    it('keeps a version 1 trial that is still running, with its end date', async () => {
      await saveV1({ kind: 'trial', plan: 'annual', endsAt: 'Dec 18, 2026' });
      await start();
      expect(text()).toContain('trial:plus');
      await tick(300);

      const saved = await stored();
      expect(saved.version).toBe(2);
      const sub = saved.state.subscription;
      if (sub.status !== 'trial') throw new Error(`Expected a trial, got ${sub.status}.`);
      expect(sub.planId).toBe('annual');
      expect(formatDay(sub.trialEndsAt)).toBe('Dec 18, 2026');
      expect(formatDay(sub.startedAt)).toBe('Dec 11, 2026');
    });

    it('keeps a trial from the first demo, stored under the legacy key', async () => {
      const { languages: _languages, ...first } = defaults;
      await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify({ ...first, language: 'English', phase: 'app', subscription: { kind: 'trial', plan: 'monthly', endsAt: 'Dec 15, 2026' } }));
      await start();
      expect(text()).toContain('trial:plus');
      await tick(300);

      const sub = (await stored()).state.subscription;
      if (sub.status !== 'trial') throw new Error(`Expected a trial, got ${sub.status}.`);
      expect(sub.planId).toBe('monthly');
      expect(formatDay(sub.trialEndsAt)).toBe('Dec 15, 2026');
    });

    it('moves an old trial whose end has passed on to the paid plan, like any other trial', async () => {
      await saveV1({ kind: 'trial', plan: 'annual', endsAt: 'Dec 1, 2026' });
      await start();
      expect(text()).toContain('active:plus');
      await tick(300);

      const sub = (await stored()).state.subscription;
      if (sub.status !== 'active') throw new Error(`Expected an active plan, got ${sub.status}.`);
      expect(sub.planId).toBe('annual');
      expect(formatDay(sub.startedAt)).toBe('Dec 1, 2026');
      expect(formatDay(sub.renewsAt)).toBe('Dec 1, 2027');
    });

    it('does the same for a version 2 trial the store has no record of', async () => {
      const ended = NOW - 2 * DAY;
      await saveState({ ...defaults, phase: 'app', subscription: { status: 'trial', planId: 'monthly', startedAt: new Date(ended - 3 * DAY).toISOString(), trialEndsAt: new Date(ended).toISOString() } });
      await start();
      expect(text()).toContain('active:plus');
      await tick(300);
      expect((await stored()).state.subscription).toEqual({ status: 'active', planId: 'monthly', startedAt: new Date(ended).toISOString(), renewsAt: new Date(ended + 30 * DAY).toISOString() });
    });

    it('keeps an old active plan', async () => {
      await saveV1({ kind: 'active', plan: 'monthly', renewsAt: 'Jan 1, 2027' });
      await start();
      expect(text()).toContain('active:plus');
      await tick(300);
      const sub = (await stored()).state.subscription;
      expect(sub).toMatchObject({ status: 'active', planId: 'monthly' });
      if (sub.status === 'active') expect(formatDay(sub.renewsAt)).toBe('Jan 1, 2027');
    });

    it('hands the plan to the store, so a refresh, a restore and a restart all agree', async () => {
      await saveV1({ kind: 'trial', plan: 'annual', endsAt: 'Dec 18, 2026' });
      await start();
      expect(JSON.parse((await AsyncStorage.getItem(MOCK_STORE_KEY))!)).toMatchObject({ synced: true, owned: { productIdentifier: 'so_plus_annual', state: { status: 'trial', planId: 'annual' } } });

      await act(async () => onAppState?.('active'));
      await tick();
      expect(text()).toContain('trial:plus');

      const restored = await createMockPurchases({ delayMs: 0 }).restorePurchases();
      await act(async () => {
        app.applyCustomerInfo(restored);
      });
      expect(text()).toContain('trial:plus');

      await tick(300);
      await restart();
      expect(text()).toContain('trial:plus');
      const sub = (await stored()).state.subscription;
      if (sub.status === 'trial') expect(formatDay(sub.trialEndsAt)).toBe('Dec 18, 2026');
    });

    it('still ends when the store says the plan lapsed', async () => {
      await saveV1({ kind: 'trial', plan: 'annual', endsAt: 'Dec 18, 2026' });
      await start();
      expect(text()).toContain('trial:plus');

      // Cancelled in the store's own settings while the app was in the background.
      const expiredAt = new Date(NOW - DAY).toISOString();
      await AsyncStorage.setItem(MOCK_STORE_KEY, JSON.stringify({ version: 1, synced: true, owned: { productIdentifier: 'so_plus_annual', state: { status: 'expired', planId: 'annual', expiredAt } } }));
      await act(async () => onAppState?.('active'));
      await tick(300);
      expect(text()).toContain('expired:free');
      expect((await stored()).state.subscription).toEqual({ status: 'expired', planId: 'annual', expiredAt });

      await restart();
      expect(text()).toContain('expired:free');
    });

    describe('already ended by the first build with the store', () => {
      // That build asked the empty store on its first start, saved "expired" and left the store's key unwritten.
      const expiredAt = new Date(NOW - 2 * DAY).toISOString();
      const ended = { status: 'expired', planId: 'annual', expiredAt } as const;
      const active = { status: 'active', planId: 'annual', startedAt: expiredAt, renewsAt: new Date(NOW + 363 * DAY).toISOString() };

      it('comes back as the active plan, and the store takes it in', async () => {
        await saveState({ ...defaults, phase: 'app', subscription: ended });
        await start();
        expect(text()).toContain('active:plus');
        expect(app.can('feed')).toBe(true);
        await tick(300);
        expect((await stored()).state.subscription).toEqual(active);
        expect(JSON.parse((await AsyncStorage.getItem(MOCK_STORE_KEY))!)).toEqual({ version: 1, synced: true, owned: { productIdentifier: 'so_plus_annual', state: active } });

        // A refresh, a restore and a restart all agree.
        await act(async () => onAppState?.('active'));
        await tick();
        const restored = await createMockPurchases({ delayMs: 0 }).restorePurchases();
        await act(async () => {
          app.applyCustomerInfo(restored);
        });
        await tick(300);
        await restart();
        expect(text()).toContain('active:plus');
        expect((await stored()).state.subscription).toEqual(active);
      });

      it('stays ended when the store has a record of its own that says so', async () => {
        await AsyncStorage.setItem(MOCK_STORE_KEY, JSON.stringify({ version: 1, synced: true, owned: { productIdentifier: 'so_plus_annual', state: ended } }));
        await saveState({ ...defaults, phase: 'app', subscription: ended });
        await start();
        expect(text()).toContain('expired:free');
        await tick(300);
        expect((await stored()).state.subscription).toEqual(ended);
        expect(JSON.parse((await AsyncStorage.getItem(MOCK_STORE_KEY))!).owned.state).toEqual(ended);
      });

      it('stays ended with a real store, which takes nothing in', async () => {
        const { adoptForDemo: _adopt, resetForDemo: _reset, ...store } = createMockPurchases({ delayMs: 0 });
        setServices({ purchases: store });
        await saveState({ ...defaults, phase: 'app', subscription: ended });
        await start();
        expect(text()).toContain('expired:free');
        expect(await AsyncStorage.getItem(MOCK_STORE_KEY)).toBeNull();
      });

      it('is forgotten by "Reset demo" once it is back', async () => {
        await saveState({ ...defaults, phase: 'app', subscription: ended });
        await start();
        expect(text()).toContain('active:plus');

        await act(async () => app.resetDemo());
        await tick(400);
        expect(text()).toContain('none:free');
        expect(await AsyncStorage.getItem(MOCK_STORE_KEY)).toBeNull();
        await restart();
        expect(text()).toContain('none:free');
        expect(await AsyncStorage.getItem(MOCK_STORE_KEY)).toBeNull();
      });
    });

    it('does not override a store that has its own record', async () => {
      await givePlus({ plan: 'monthly', now: NOW });
      await saveV1({ kind: 'trial', plan: 'annual', endsAt: 'Dec 18, 2026' });
      await start();
      expect(app.subscription).toMatchObject({ status: 'trial', planId: 'monthly' });
    });

    it('ends a plan a real store knows nothing about: only the mock store takes one in', async () => {
      const { adoptForDemo: _adopt, resetForDemo: _reset, ...store } = createMockPurchases({ delayMs: 0 });
      setServices({ purchases: store });
      await saveV1({ kind: 'trial', plan: 'annual', endsAt: 'Dec 18, 2026' });
      await start();
      expect(text()).toContain('expired:free');
      await tick(300);
      expect((await stored()).state.subscription).toMatchObject({ status: 'expired', planId: 'annual' });
      expect(await AsyncStorage.getItem(MOCK_STORE_KEY)).toBeNull();
    });

    it('is forgotten by "Reset demo" like any other purchase', async () => {
      await saveV1({ kind: 'trial', plan: 'annual', endsAt: 'Dec 18, 2026' });
      await start();
      expect(text()).toContain('trial:plus');

      await act(async () => app.resetDemo());
      await tick(400);
      expect(text()).toContain('none:free');
      expect(await AsyncStorage.getItem(MOCK_STORE_KEY)).toBeNull();

      await restart();
      expect(text()).toContain('none:free');
      expect(await AsyncStorage.getItem(MOCK_STORE_KEY)).toBeNull();
    });
  });

  it('asks the store again when the app comes back to the foreground', async () => {
    await start();
    expect(text()).toContain('none:free');

    // Bought somewhere else while the app was in the background.
    await givePlus({ plan: 'monthly' });
    expect(onAppState).not.toBeNull();
    await act(async () => onAppState?.('active'));
    await tick();
    expect(text()).toContain('trial:plus');
    expect(app.subscription).toMatchObject({ status: 'trial', planId: 'monthly' });

    // Going to the background asks nothing.
    const spy = jest.fn(async () => {
      throw new Error('not asked');
    });
    setServices({ purchases: { ...createMockPurchases({ delayMs: 0 }), getCustomerInfo: spy } });
    await act(async () => onAppState?.('background'));
    await tick();
    expect(spy).not.toHaveBeenCalled();
  });

  it('applies what a purchase answers, and a slow refresh never overwrites it', async () => {
    const store = createMockPurchases({ delayMs: 0 });
    let answerRefresh: () => void = () => undefined;
    let slow = false;
    setServices({
      purchases: {
        ...store,
        // The refresh reads the store before the purchase, and answers after it.
        getCustomerInfo: async () => {
          const before = await store.getCustomerInfo();
          if (slow) await new Promise<void>((resolve) => (answerRefresh = resolve));
          return before;
        },
      },
    });
    await start();
    expect(text()).toContain('none:free');

    slow = true;
    let refresh: Promise<void> = Promise.resolve();
    await act(async () => {
      refresh = app.refreshSubscription();
    });
    const { customerInfo } = await store.purchasePackage(packageForPlan(await store.getOfferings('US'), 'annual')!);
    let applied: SubscriptionState = { status: 'none' };
    await act(async () => {
      applied = app.applyCustomerInfo(customerInfo);
    });
    expect(applied.status).toBe('trial');
    expect(text()).toContain('trial:plus');

    await act(async () => {
      answerRefresh();
      await refresh;
    });
    await tick();
    expect(text()).toContain('trial:plus');
  });

  it('"Reset demo" clears the stored state, the mock store and the analytics id', async () => {
    await givePlus({ now: NOW });
    await start();
    await tick(300);
    expect(text()).toContain('trial:plus');
    expect(await AsyncStorage.getItem(ANALYTICS_KEY)).not.toBeNull();
    const idBefore = await AsyncStorage.getItem(ANALYTICS_KEY);

    await act(async () => app.resetDemo());
    await tick(400);

    expect(text()).toContain('none:free');
    expect(await AsyncStorage.getItem(MOCK_STORE_KEY)).toBeNull();
    expect(hasPlus(await createMockPurchases({ delayMs: 0 }).getCustomerInfo())).toBe(false);
    // A new anonymous id replaced the old one.
    const idAfter = await AsyncStorage.getItem(ANALYTICS_KEY);
    expect(idAfter).not.toBeNull();
    expect(idAfter).not.toBe(idBefore);
    expect(app.phase).toBe('splash');
  });
});
