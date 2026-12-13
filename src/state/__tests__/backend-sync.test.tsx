/**
 * The app state wired to the backend service: the real provider and the real
 * sync engine, over the in-memory server. What the server sends must land in
 * the app state and in local storage, like any other edit.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { act, useEffect } from 'react';
import { Text } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

import { formatDay } from '@/src/domain';
import type { BackendService } from '@/src/services/backend/service';
import { SYNC_META_KEY, createSyncEngine } from '@/src/services/backend/sync';
import { resetServices, setServices } from '@/src/services/registry';
import { sampleState } from '@/src/testing/backendFixtures';
import { createFakeSupabase, type FakeClient, type FakeSupabase } from '@/src/testing/fakeSupabase';

import { AppProvider, HydrationGate, useApp } from '../AppContext';
import { defaults, migrate, type Persisted } from '../schema';
import { STORAGE_KEY, saveState } from '../storage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The app as the screen last saw it. */
let app: ReturnType<typeof useApp>;
function Screen() {
  const seen = useApp();
  useEffect(() => {
    app = seen;
  });
  return <Text>{`${seen.phase}:${seen.name}:${seen.goalIds.join(',')}`}</Text>;
}

const tree = (
  <AppProvider>
    <HydrationGate fallback={<Text>splash</Text>}>
      <Screen />
    </HydrationGate>
  </AppProvider>
);

/** The registry's backend entry, over the real engine and the given client. */
function backendOver(client: FakeClient) {
  const engine = createSyncEngine({ client, now: Date.now, storage: AsyncStorage, blank: defaults, sanitize: (s) => migrate(s, 1) });
  const log: string[] = [];
  const backend: BackendService = {
    configured: true,
    start(apply) {
      log.push('start');
      engine.start(apply);
      return () => {
        log.push('stop');
        engine.stop();
      };
    },
    stateChanged(state) {
      log.push(`state:${state.phase}:${state.name}`);
      engine.stateChanged(state);
    },
    sync: () => engine.sync(),
    reset() {
      log.push('reset');
      return engine.reset();
    },
    getStatus: () => engine.getStatus(),
    subscribe: (listener) => engine.subscribe(listener),
    linkEmail: async () => ({ ok: false, reason: 'not in this test' }),
    linkApple: async () => ({ ok: false, reason: 'not in this test' }),
  };
  return { backend, engine, log };
}

const stored = async (): Promise<Persisted> => JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? '{}').state;
const text = (root: Root) => JSON.stringify(root.container.toJSON());
/** Lets timers (the state writer, the push pause) and the requests behind them run. */
const wait = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

let root: Root;
let server: FakeSupabase;

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  server = createFakeSupabase();
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  resetServices();
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('AppProvider and the backend', () => {
  it('starts sync only after the stored state has loaded, and sends that state, not the defaults', async () => {
    await saveState(sampleState());
    const { backend, log } = backendOver(server.connect());
    setServices({ backend });

    act(() => root.render(tree));
    expect(text(root)).toContain('splash');
    expect(log).toEqual([]);

    await wait(0);
    expect(log).toEqual(['start', 'state:app:Ana']);
    expect(server.rows('profiles')).toEqual([expect.objectContaining({ id: 'user-1', name: 'Ana' })]);
    expect(server.rows('goals').map((g) => g.client_id)).toEqual(['tango', 'paris', 'run']);
    expect(backend.getStatus()).toMatchObject({ status: 'synced', account: 'guest' });
  });

  it('sends an edit after the pause, without the screen waiting for it', async () => {
    await saveState(sampleState());
    const { backend } = backendOver(server.connect());
    setServices({ backend });
    await act(async () => root.render(tree));
    await wait(0);

    server.offline = true;
    act(() => app.setName('Anna'));
    expect(text(root)).toContain('app:Anna');
    await wait(1500);
    expect(backend.getStatus()).toMatchObject({ status: 'offline', pending: true });
    expect((await stored()).name).toBe('Anna');

    server.offline = false;
    await wait(2000);
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Anna' });
    expect(backend.getStatus()).toMatchObject({ status: 'synced', pending: false });
  });

  it('restores a new install from the server, onto the screen and into local storage', async () => {
    const phone = server.connect();
    await saveState(sampleState());
    setServices({ backend: backendOver(phone).backend });
    await act(async () => root.render(tree));
    await wait(0);
    await act(async () => root.unmount());

    // The same account on a new install: nothing stored.
    await AsyncStorage.clear();
    const tablet = backendOver(server.connect(phone.auth.user()));
    setServices({ backend: tablet.backend });
    root = createRoot();
    await act(async () => root.render(tree));
    await wait(0);

    expect(text(root)).toContain('app:Ana:tango,paris,run');
    expect(app.planItems).toEqual(sampleState().planItems);
    expect(app.saved).toEqual(sampleState().saved);
    await wait(300);
    expect(await stored()).toEqual(sampleState());
    expect(JSON.parse((await AsyncStorage.getItem(SYNC_META_KEY)) ?? '{}')).toMatchObject({ userId: 'user-1', ready: true });
  });

  it('brings in a change from another device on the next sync, and keeps it after a restart', async () => {
    const phone = server.connect();
    await saveState(sampleState());
    const { backend } = backendOver(phone);
    setServices({ backend });
    await act(async () => root.render(tree));
    await wait(0);

    server.touch('profiles', () => true, { city: 'Salta', client_updated_at: new Date(Date.now() + 60_000).toISOString() });
    server.touch('goals', (g) => g.client_id === 'paris', { deleted_at: new Date().toISOString(), client_updated_at: new Date(Date.now() + 60_000).toISOString() });
    await act(async () => backend.sync());

    expect(app.city).toBe('Salta');
    expect(text(root)).toContain('app:Ana:tango,run');
    await wait(1800);
    expect(await stored()).toMatchObject({ city: 'Salta', goalIds: ['tango', 'run'] });
    // The tile of a goal that is gone goes with it, and that is sent as a tombstone.
    expect(app.board.map((b) => b.goalId)).toEqual(['tango', 'run']);
    expect(server.rows('pins').filter((p) => p.deleted_at).map((p) => p.goal_client_ids)).toEqual([['paris']]);
  });

  it('keeps a demo trial from an older build through the first sync and a pull from another device', async () => {
    const phone = server.connect();
    await saveState(sampleState());
    setServices({ backend: backendOver(phone).backend });
    await act(async () => root.render(tree));
    await wait(0);
    await act(async () => root.unmount());

    // The same account on a device whose state a build before schema version 2 wrote: the trial in its old shape, nothing in the store.
    await AsyncStorage.clear();
    const endsAt = formatDay(new Date(Date.now() + 5 * 86_400_000).toISOString());
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, savedAt: 1, state: { ...sampleState(), subscription: { kind: 'trial', plan: 'annual', endsAt } } }));
    const tablet = backendOver(server.connect(phone.auth.user()));
    setServices({ backend: tablet.backend });
    root = createRoot();
    await act(async () => root.render(tree));
    await wait(0);
    expect(app.subscription).toMatchObject({ status: 'trial', planId: 'annual' });

    server.touch('profiles', () => true, { city: 'Salta', client_updated_at: new Date(Date.now() + 60_000).toISOString() });
    await act(async () => tablet.backend.sync());
    expect(app.city).toBe('Salta');
    await act(async () => app.refreshSubscription());
    await wait(1800);

    const { subscription } = await stored();
    if (subscription.status !== 'trial') throw new Error(`Expected a trial, got ${subscription.status}.`);
    expect(formatDay(subscription.trialEndsAt)).toBe(endsAt);
  });

  it('reset demo clears the app state and the sync notes, and signs out', async () => {
    const phone = server.connect();
    await saveState(sampleState());
    const { backend, log } = backendOver(phone);
    setServices({ backend });
    await act(async () => root.render(tree));
    await wait(0);
    expect(await AsyncStorage.getItem(SYNC_META_KEY)).not.toBeNull();

    await act(async () => app.resetDemo());
    expect(log).toContain('reset');
    expect(phone.auth.user()).toBeNull();
    expect(await AsyncStorage.getItem(SYNC_META_KEY)).toBeNull();
    expect(text(root)).toContain(`splash:${defaults.name}:`);
    // The account that was signed out keeps its rows.
    expect(server.rows('goals').filter((g) => g.user_id === 'user-1' && !g.deleted_at)).toHaveLength(3);
  });

  it('stops sync when the provider unmounts', async () => {
    const { backend, log } = backendOver(server.connect());
    setServices({ backend });
    await act(async () => root.render(tree));
    await wait(0);
    await act(async () => root.unmount());
    expect(log[log.length - 1]).toBe('stop');
    root = createRoot();
  });
});
