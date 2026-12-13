import { defaults, migrate, type Persisted } from '@/src/state/schema';
import { sampleState, tile } from '@/src/testing/backendFixtures';
import { createFakeSupabase, createMemoryStore, type FakeSupabase } from '@/src/testing/fakeSupabase';
import type { AuthUser } from '../auth';

import { PUSH_DEBOUNCE_MS, SYNC_META_KEY, createSyncEngine, isPristine, type SyncMeta } from '../sync';

const T0 = Date.UTC(2026, 11, 13, 12, 0, 0);
let clock = T0;
const iso = (ms: number) => new Date(ms).toISOString();

type Edit = Partial<Persisted> | ((state: Persisted) => Persisted);

/** One install of the app: its state, its sync notes, its session. */
function device(
  server: FakeSupabase,
  given: { state?: Persisted; user?: AuthUser | null; store?: ReturnType<typeof createMemoryStore>; sanitize?: (s: Persisted) => Persisted } = {},
) {
  const client = server.connect(given.user ?? null);
  const store = given.store ?? createMemoryStore();
  const engine = createSyncEngine({ client, now: () => clock, storage: store, blank: defaults, sanitize: given.sanitize });
  const dev = {
    client,
    store,
    engine,
    state: given.state ?? defaults,
    /** How many times the server changed this device's state. */
    applied: 0,
    /** The app after its stored state has loaded. Resolves when the first sync has ended. */
    async open() {
      engine.start((update) => {
        dev.state = update(dev.state);
        dev.applied++;
        engine.stateChanged(dev.state);
      });
      engine.stateChanged(dev.state);
      await engine.flush();
    },
    edit(change: Edit) {
      dev.state = typeof change === 'function' ? change(dev.state) : { ...dev.state, ...change };
      engine.stateChanged(dev.state);
    },
    /** Lets the debounced push fire and finish. */
    async settle() {
      await jest.advanceTimersByTimeAsync(PUSH_DEBOUNCE_MS);
      await engine.flush();
    },
    async editAndPush(change: Edit) {
      dev.edit(change);
      await dev.settle();
    },
    meta(): SyncMeta {
      return JSON.parse(store.data.get(SYNC_META_KEY) ?? 'null') as SyncMeta;
    },
    status: () => engine.getStatus(),
  };
  return dev;
}

/** Everything sync carries: the state without the subscription. */
const synced = (state: Persisted) => ({ ...state, subscription: null });
const alive = (server: FakeSupabase, table: string) => server.rows(table).filter((row) => !row.deleted_at);
const writes = (server: FakeSupabase) => server.calls.filter((call) => call.op !== 'select');
/** One per pull: every pull reads the subscription row once. */
const pulls = (server: FakeSupabase) => server.calls.filter((call) => call.table === 'subscription_status' && call.op === 'select').length;
const removeGoal = (goalId: string) => (state: Persisted): Persisted => ({
  ...state,
  goalIds: state.goalIds.filter((id) => id !== goalId),
  board: state.board.filter((item) => item.goalId !== goalId),
});

/** Two installs signed in as the same user, both in sync. */
async function pair(server: FakeSupabase, state = sampleState()) {
  const phone = device(server, { state });
  await phone.open();
  const tablet = device(server, { user: phone.client.auth.user() });
  await tablet.open();
  return { phone, tablet };
}

beforeEach(() => {
  clock = T0;
  jest.useFakeTimers();
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('signing in', () => {
  it('stays local-only, without throwing, when anonymous sign-ins are disabled', async () => {
    const server = createFakeSupabase({ anonymousSignIns: false });
    const phone = device(server, { state: sampleState() });
    await expect(phone.open()).resolves.toBeUndefined();
    expect(phone.status()).toMatchObject({ status: 'local-only', account: 'none' });
    expect(phone.status().reason).toMatch(/anonymous sign-ins are disabled/i);
    expect(server.calls).toEqual([]);
    expect(phone.state).toEqual(sampleState());
  });

  it('does not ask again on every edit, only on the next start or foreground', async () => {
    const server = createFakeSupabase({ anonymousSignIns: false });
    const phone = device(server, { state: sampleState() });
    await phone.open();
    await phone.editAndPush({ name: 'Zoe' });
    await phone.editAndPush({ city: 'Salta' });
    expect(phone.client.auth.signIns).toBe(1);
    // No retry timer either: nothing will change until someone flips the switch in the dashboard.
    expect(jest.getTimerCount()).toBe(0);

    await phone.engine.sync();
    expect(phone.client.auth.signIns).toBe(2);
    expect(phone.status().status).toBe('local-only');
  });

  it('syncs the local board once anonymous sign-ins are turned on', async () => {
    const server = createFakeSupabase({ anonymousSignIns: false });
    const phone = device(server, { state: sampleState() });
    await phone.open();
    await phone.editAndPush({ name: 'Zoe' });

    server.anonymousSignIns = true;
    await phone.engine.sync();
    expect(phone.status()).toMatchObject({ status: 'synced', account: 'guest', pending: false });
    expect(phone.status().reason).toBeUndefined();
    expect(server.rows('profiles')).toHaveLength(1);
    expect(server.rows('profiles')[0]).toMatchObject({ id: 'user-1', name: 'Zoe' });
    expect(alive(server, 'goals')).toHaveLength(3);
  });

  it('reuses the stored session', async () => {
    const server = createFakeSupabase();
    const user = server.newUser();
    const phone = device(server, { state: sampleState(), user });
    await phone.open();
    expect(phone.client.auth.signIns).toBe(0);
    expect(server.rows('profiles')[0]).toMatchObject({ id: user.id });
  });

  it('adopts a stored email session, even with anonymous sign-ins disabled', async () => {
    const server = createFakeSupabase({ anonymousSignIns: false });
    const user: AuthUser = { id: 'account-1', is_anonymous: false, email: 'ana@example.com' };
    const phone = device(server, { state: sampleState(), user });
    await phone.open();
    expect(phone.client.auth.signIns).toBe(0);
    expect(phone.status()).toMatchObject({ status: 'synced', account: 'account', pending: false });
    expect(server.rows('profiles')[0]).toMatchObject({ id: 'account-1', name: 'Ana' });
    expect(alive(server, 'goals').map((g) => g.user_id)).toEqual(['account-1', 'account-1', 'account-1']);

    clock += 1000;
    await phone.editAndPush({ city: 'Salta' });
    expect(server.rows('profiles')[0]).toMatchObject({ city: 'Salta', client_updated_at: iso(clock) });
    expect(phone.client.auth.signIns).toBe(0);
  });

  it('reports a linked account as an account, with the same user and rows', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    expect(phone.status().account).toBe('guest');
    await phone.client.auth.updateUser({ email: 'ana@example.com' });
    const before = writes(server).length;
    await phone.engine.sync();
    expect(phone.status()).toMatchObject({ status: 'synced', account: 'account' });
    expect(phone.client.auth.user()?.id).toBe('user-1');
    expect(writes(server)).toHaveLength(before);
  });
});

describe('first sign-in', () => {
  it('migrates an existing local board: profile, board, goals, pins, plan items, saved and hidden', async () => {
    const server = createFakeSupabase();
    const state = sampleState();
    const phone = device(server, { state });
    await phone.open();

    expect(phone.status()).toMatchObject({ status: 'synced', account: 'guest', pending: false, lastSyncedAt: T0 });
    expect(server.rows('profiles')).toEqual([
      expect.objectContaining({ id: 'user-1', name: 'Ana', city: 'Mendoza', locale: 'es', region: 'AR', client_updated_at: iso(T0) }),
    ]);
    expect(server.rows('profiles')[0].progress).toEqual({ phase: 'app', onboardingStep: 'trial' });

    const [board] = server.rows('boards');
    expect(server.rows('boards')).toHaveLength(1);
    expect(board).toMatchObject({ user_id: 'user-1', client_id: 'main', deleted_at: null });

    expect(server.rows('goals').map((g) => [g.client_id, g.taxonomy_id, g.source, g.position, g.board_id, g.user_id])).toEqual([
      ['tango', 'tango', 'link', 0, board.id, 'user-1'],
      ['paris', 'paris', 'photo', 1, board.id, 'user-1'],
      ['run', 'run', 'voice', 2, board.id, 'user-1'],
    ]);
    expect(server.rows('pins').map((p) => [p.client_id, p.kind, p.goal_client_ids, p.board_id])).toEqual(
      state.board.map((item) => [item.id, item.kind, [item.goalId], board.id]),
    );
    expect(server.rows('plan_items').map((p) => [p.client_id, p.goal_ref, p.done, p.position])).toEqual([
      ['p0', 'tango', true, 0],
      ['lesson:run:3', 'run', false, 1],
    ]);
    expect(server.rows('feed_events').map((e) => [e.card_id, e.event])).toEqual([
      ['tidbit:paris:9', 'saved'],
      ['lesson:tango:1', 'saved'],
      ['event:tango:4', 'hidden'],
      ['tip:paris:2', 'hidden'],
    ]);
    expect(server.rows('feed_events')[0].payload).toEqual({ item: state.saved[0], order: 1 });
    for (const table of ['goals', 'pins', 'plan_items', 'feed_events']) {
      expect(server.rows(table).every((row) => row.client_updated_at === iso(T0) && row.deleted_at === null)).toBe(true);
    }
    // The local state is untouched: nothing came back.
    expect(phone.state).toBe(state);
    expect(phone.applied).toBe(0);
  });

  it('inserts the board row before the rows that point at it, and upserts on the unique keys', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    const order = writes(server).map((call) => call.table);
    expect(order.indexOf('boards')).toBeLessThan(order.indexOf('goals'));
    expect(order.indexOf('boards')).toBeLessThan(order.indexOf('pins'));
    expect(order).toEqual(['boards', 'profiles', 'goals', 'pins', 'plan_items', 'feed_events']);
  });

  it('keeps its notes apart from the app state, under scrollonward:sync:v1', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    expect([...phone.store.data.keys()]).toEqual(['scrollonward:sync:v1']);
    const meta = phone.meta();
    expect(meta).toMatchObject({ version: 1, userId: 'user-1', ready: true, pending: false, lastSyncedAt: T0 });
    expect(meta.boardId).toBe(server.rows('boards')[0].id);
    expect(meta.rows['goals:tango']).toEqual({ at: T0, h: expect.any(String) });
    expect(meta.rows['feed_events:saved:tidbit:paris:9'].at).toBe(T0);
    // A later sync reads only what changed after the cursor: nothing.
    expect(Object.keys(meta.cursors).sort()).toEqual([]);
    await phone.engine.sync();
    expect(Object.keys(phone.meta().cursors).sort()).toEqual(['feed_events', 'goals', 'pins', 'plan_items', 'profiles']);
    expect(phone.applied).toBe(0);
  });

  it('restores a pristine install from the server', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();

    const tablet = device(server, { user: phone.client.auth.user() });
    expect(isPristine(tablet.state)).toBe(true);
    const before = writes(server).length;
    await tablet.open();

    expect(synced(tablet.state)).toEqual(synced(phone.state));
    expect(tablet.applied).toBe(1);
    expect(tablet.status()).toMatchObject({ status: 'synced', pending: false });
    // Restoring writes nothing: the defaults of a new install never reach the server.
    expect(writes(server)).toHaveLength(before);
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Ana' });
    expect(tablet.meta()).toMatchObject({ userId: 'user-1', ready: true, pending: false });
  });

  it('restores over another user\'s local data when the notes name a different user', async () => {
    const server = createFakeSupabase();
    const ana = device(server, { state: sampleState() });
    await ana.open();
    const leoState: Persisted = { ...defaults, phase: 'app', name: 'Leo', goalIds: ['cook'], board: [tile('cook')], planItems: [] };
    const leo = device(server, { state: leoState });
    await leo.open();
    expect(leo.client.auth.user()?.id).toBe('user-2');

    // Ana's device, with Ana's board and notes, signs in to Leo's account.
    const handed = device(server, { state: ana.state, store: ana.store, user: leo.client.auth.user() });
    expect(isPristine(handed.state)).toBe(false);
    const before = writes(server).length;
    await handed.open();

    expect(synced(handed.state)).toEqual(synced(leoState));
    expect(handed.meta().userId).toBe('user-2');
    expect(Object.keys(handed.meta().rows).some((id) => id === 'goals:tango')).toBe(false);
    // Neither account was written to: Ana's rows are all still there, and none became Leo's.
    expect(writes(server)).toHaveLength(before);
    expect(alive(server, 'goals').map((g) => [g.user_id, g.client_id])).toEqual([
      ['user-1', 'tango'],
      ['user-1', 'paris'],
      ['user-1', 'run'],
      ['user-2', 'cook'],
    ]);
  });

  it('moves the local board to a new user when the server has none for them', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    // The stored session is gone (signed out elsewhere, token revoked): the next start is a new guest.
    const again = device(server, { state: phone.state, store: phone.store });
    await again.open();
    expect(again.client.auth.user()?.id).toBe('user-2');
    expect(again.state).toEqual(sampleState());
    expect(alive(server, 'goals').filter((g) => g.user_id === 'user-2').map((g) => g.client_id)).toEqual(['tango', 'paris', 'run']);
    expect(again.meta()).toMatchObject({ userId: 'user-2', ready: true });
  });

  it('merges when both sides have a board: nothing is dropped, the server wins where both have the row', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    clock += 60_000;
    const local: Persisted = { ...defaults, phase: 'app', name: 'Tablet', goalIds: ['cook'], board: [tile('cook')], planItems: [{ id: 'mine', title: 'Buy a wok', goal: 'cook', done: false }] };
    const tablet = device(server, { state: local, user: phone.client.auth.user() });
    await tablet.open();

    expect(tablet.state.name).toBe('Ana');
    expect([...tablet.state.goalIds].sort()).toEqual(['cook', 'paris', 'run', 'tango']);
    expect(tablet.state.board.map((b) => b.goalId).sort()).toEqual(['cook', 'paris', 'run', 'tango']);
    expect(tablet.state.planItems.map((p) => p.id).sort()).toEqual(['lesson:run:3', 'mine', 'p0']);
    expect(alive(server, 'goals').map((g) => g.client_id).sort()).toEqual(['cook', 'paris', 'run', 'tango']);
    // What only the tablet had went up stamped with its own clock, not with "unknown".
    expect(server.rows('goals').find((g) => g.client_id === 'cook')).toMatchObject({ client_updated_at: iso(clock) });
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Ana' });

    await phone.engine.sync();
    expect([...phone.state.goalIds].sort()).toEqual(['cook', 'paris', 'run', 'tango']);
    expect(phone.state.planItems.map((p) => p.id)).toContain('mine');
  });

  it('does not restore over a board in progress when the restore fails half way', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    const tablet = device(server, { user: phone.client.auth.user() });
    // The board is found, then the connection drops while the rows are read.
    server.failWhen((call) => call.table === 'pins' && call.op === 'select');
    await tablet.open();
    expect(tablet.status().status).toBe('offline');
    expect(tablet.state).toBe(defaults);
    expect(writes(server).filter((call) => call.rows?.some((row) => row.name === defaults.name))).toEqual([]);

    await jest.advanceTimersByTimeAsync(2000);
    await tablet.engine.flush();
    expect(synced(tablet.state)).toEqual(synced(phone.state));
    // The defaults of the new install never overwrote the profile.
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Ana' });
  });
});

describe('push', () => {
  it('waits about 1.5 s after the last change and sends one batch', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    const before = server.calls.length;

    clock += 5000;
    phone.edit({ name: 'A' });
    await jest.advanceTimersByTimeAsync(1000);
    phone.edit({ name: 'An' });
    await jest.advanceTimersByTimeAsync(1000);
    phone.edit({ name: 'Anna' });
    await jest.advanceTimersByTimeAsync(PUSH_DEBOUNCE_MS - 1);
    expect(server.calls).toHaveLength(before);

    await jest.advanceTimersByTimeAsync(1);
    await phone.engine.flush();
    const sent = server.calls.slice(before);
    expect(sent.map((call) => [call.table, call.op])).toEqual([['profiles', 'upsert']]);
    expect(sent[0].rows).toEqual([expect.objectContaining({ id: 'user-1', name: 'Anna', client_updated_at: iso(clock) })]);
    expect(phone.status()).toMatchObject({ status: 'synced', pending: false });
  });

  it('sends only the rows that changed, and nothing at all when nothing did', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    const before = server.calls.length;

    await phone.editAndPush((s) => ({ ...s }));
    expect(server.calls).toHaveLength(before);

    clock += 1000;
    await phone.editAndPush((s) => ({ ...s, planItems: s.planItems.map((p) => (p.id === 'lesson:run:3' ? { ...p, done: true } : p)) }));
    const sent = server.calls.slice(before);
    expect(sent.map((call) => [call.table, call.op, call.rows?.length])).toEqual([['plan_items', 'upsert', 1]]);
    expect(server.rows('plan_items')[1]).toMatchObject({ client_id: 'lesson:run:3', done: true, client_updated_at: iso(clock) });
    expect(server.rows('plan_items')[0]).toMatchObject({ client_id: 'p0', client_updated_at: iso(T0) });
  });

  it('sends in batches', async () => {
    const server = createFakeSupabase();
    const less: Record<string, boolean> = {};
    for (let i = 0; i < 250; i++) less[`card-${i}`] = true;
    const phone = device(server, { state: { ...sampleState(), saved: [], less } });
    await phone.open();
    expect(server.calls.filter((call) => call.table === 'feed_events' && call.op === 'upsert').map((call) => call.rows?.length)).toEqual([100, 100, 50]);
    expect(server.rows('feed_events')).toHaveLength(250);
  });

  it('sends what is waiting right away when the app goes to the background', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    phone.edit({ city: 'Salta' });
    await phone.engine.flush();
    expect(server.rows('profiles')[0]).toMatchObject({ city: 'Salta' });
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('tombstones', () => {
  it('marks removed rows deleted instead of deleting them', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    const pin = phone.state.board.find((b) => b.goalId === 'paris')!;

    clock += 1000;
    await phone.editAndPush((s) => ({ ...removeGoal('paris')(s), saved: s.saved.slice(1), planItems: s.planItems.slice(1), less: {} }));

    expect(server.rows('goals')).toHaveLength(3);
    expect(server.rows('goals').find((g) => g.client_id === 'paris')).toMatchObject({ deleted_at: iso(clock), client_updated_at: iso(clock), taxonomy_id: 'paris' });
    expect(server.rows('pins').find((p) => p.client_id === pin.id)).toMatchObject({ deleted_at: iso(clock) });
    // Un-saving sets deleted_at on the saved event.
    expect(server.rows('feed_events').find((e) => e.card_id === 'tidbit:paris:9')).toMatchObject({ event: 'saved', deleted_at: iso(clock) });
    expect(server.rows('feed_events').find((e) => e.card_id === 'lesson:tango:1')).toMatchObject({ event: 'saved', deleted_at: null });
    expect(server.rows('feed_events').filter((e) => e.event === 'hidden').every((e) => e.deleted_at === iso(clock))).toBe(true);
    expect(server.rows('plan_items').map((p) => [p.client_id, p.deleted_at])).toEqual([['p0', iso(clock)], ['lesson:run:3', null]]);
    // The goals after the removed one moved up.
    expect(alive(server, 'goals').map((g) => [g.client_id, g.position])).toEqual([['tango', 0], ['run', 1]]);
    expect(phone.meta().rows['goals:paris']).toEqual({ at: clock, deleted: true });
  });

  it('removes locally what another device deleted', async () => {
    const server = createFakeSupabase();
    const { phone, tablet } = await pair(server);
    clock += 1000;
    await phone.editAndPush((s) => ({ ...removeGoal('paris')(s), saved: s.saved.slice(1) }));

    await tablet.engine.sync();
    expect(tablet.state.goalIds).toEqual(['tango', 'run']);
    expect(tablet.state.board.map((b) => b.goalId)).toEqual(['tango', 'run']);
    expect(tablet.state.saved.map((s) => s.id)).toEqual(['lesson:tango:1']);
    expect(synced(tablet.state)).toEqual(synced(phone.state));
    // And it does not send the deletion back.
    const before = writes(server).length;
    await tablet.settle();
    expect(writes(server)).toHaveLength(before);
  });

  it('brings a row back when it is added again', async () => {
    const server = createFakeSupabase();
    const { phone, tablet } = await pair(server);
    const original = phone.state;
    clock += 1000;
    await phone.editAndPush(removeGoal('run'));
    clock += 1000;
    await phone.editAndPush(() => original);
    expect(server.rows('goals').find((g) => g.client_id === 'run')).toMatchObject({ deleted_at: null, client_updated_at: iso(clock), position: 2 });
    expect(server.rows('goals')).toHaveLength(3);

    await tablet.engine.sync();
    expect(tablet.state.goalIds).toEqual(['tango', 'paris', 'run']);
  });

  it('lets a newer edit beat an older deletion, and a newer deletion beat an older edit', async () => {
    const server = createFakeSupabase();
    const { phone, tablet } = await pair(server);
    const done = (id: string) => (s: Persisted): Persisted => ({ ...s, planItems: s.planItems.map((p) => (p.id === id ? { ...p, done: !p.done } : p)) });
    const drop = (id: string) => (s: Persisted): Persisted => ({ ...s, planItems: s.planItems.filter((p) => p.id !== id) });

    server.offline = true;
    clock += 1000;
    await tablet.editAndPush(drop('p0')); // deleted at +1 s
    await phone.editAndPush(drop('lesson:run:3')); // deleted at +1 s
    clock += 1000;
    await phone.editAndPush(done('p0')); // edited at +2 s: newer than the tablet's deletion
    clock -= 2000;
    await tablet.editAndPush(done('lesson:run:3')); // edited at +0 s: older than the phone's deletion
    clock += 5000;
    server.offline = false;

    await phone.engine.sync();
    await tablet.engine.sync();
    await phone.engine.sync();

    for (const dev of [phone, tablet]) {
      expect(dev.state.planItems).toEqual([{ id: 'p0', title: 'Book a beginner class, Thu 20:00', goal: 'tango', done: false }]);
    }
    expect(server.rows('plan_items').map((p) => [p.client_id, p.done, p.deleted_at === null])).toEqual([
      ['p0', false, true],
      ['lesson:run:3', false, false],
    ]);
  });
});

describe('pull: last write wins', () => {
  async function bothEdit(phoneAt: number, tabletAt: number) {
    const server = createFakeSupabase();
    const { phone, tablet } = await pair(server);
    server.offline = true;
    clock = T0 + phoneAt;
    await phone.editAndPush({ name: 'Phone' });
    clock = T0 + tabletAt;
    await tablet.editAndPush({ name: 'Tablet' });
    clock = T0 + 60_000;
    server.offline = false;
    return { server, phone, tablet };
  }

  it('takes the server row when it is newer than the local edit', async () => {
    const { server, phone, tablet } = await bothEdit(1000, 2000);
    await tablet.engine.sync();
    const before = writes(server).length;
    await phone.engine.sync();
    expect(phone.state.name).toBe('Tablet');
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Tablet', client_updated_at: iso(T0 + 2000) });
    // The losing edit is not sent.
    expect(writes(server)).toHaveLength(before);
    expect(phone.status()).toMatchObject({ status: 'synced', pending: false });
  });

  it('keeps the local edit when it is newer, and sends it over the server row', async () => {
    const { server, phone, tablet } = await bothEdit(1000, 2000);
    await phone.engine.sync();
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Phone' });
    await tablet.engine.sync();
    expect(tablet.state.name).toBe('Tablet');
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Tablet', client_updated_at: iso(T0 + 2000) });
    await phone.engine.sync();
    expect(phone.state.name).toBe('Tablet');
  });

  it('sends a newer local version again when an older one reaches the server late', async () => {
    const { server, phone, tablet } = await bothEdit(2000, 1000);
    // Phone (newer) first, then the tablet's older edit lands on top of it.
    await phone.engine.sync();
    server.touch('profiles', () => true, { name: 'Tablet', client_updated_at: '2026-12-13T12:00:01+00:00' });
    await phone.engine.sync();
    expect(phone.state.name).toBe('Phone');
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Phone', client_updated_at: iso(T0 + 2000) });
    await tablet.engine.sync();
    expect(tablet.state.name).toBe('Phone');
  });

  it('keeps the local row on a tie', async () => {
    const { server, phone, tablet } = await bothEdit(1000, 1000);
    await phone.engine.sync();
    await tablet.engine.sync();
    // The tablet's edit was waiting, so it went up; neither device gives its own row away.
    expect(tablet.state.name).toBe('Tablet');
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Tablet' });
    const before = writes(server).length;
    await phone.engine.sync();
    expect(phone.state.name).toBe('Phone');
    expect(phone.applied).toBe(0);
    // And a tie is not sent again: the two would overwrite each other for ever.
    expect(writes(server)).toHaveLength(before);
  });

  it('merges row by row: edits to different rows both survive', async () => {
    const server = createFakeSupabase();
    const { phone, tablet } = await pair(server);
    clock += 1000;
    await phone.editAndPush({ city: 'Salta' });
    clock += 1000;
    await tablet.editAndPush((s) => ({ ...s, planItems: [...s.planItems, { id: 'new', title: 'Stretch', goal: 'run', done: false }] }));
    await phone.engine.sync();
    await tablet.engine.sync();
    for (const dev of [phone, tablet]) {
      expect(dev.state.city).toBe('Salta');
      expect(dev.state.planItems.map((p) => p.id)).toEqual(['p0', 'lesson:run:3', 'new']);
    }
    expect(synced(tablet.state)).toEqual(synced(phone.state));
  });

  it('reads only rows changed after the cursor', async () => {
    const server = createFakeSupabase();
    const { phone, tablet } = await pair(server);
    await phone.engine.sync();
    clock += 1000;
    await tablet.editAndPush({ city: 'Salta' });
    const cursor = phone.meta().cursors.profiles;
    await phone.engine.sync();
    expect(phone.applied).toBe(1);
    expect(phone.state.city).toBe('Salta');
    expect(phone.meta().cursors.profiles! > cursor!).toBe(true);
    await phone.engine.sync();
    expect(phone.applied).toBe(1);
  });

  it('keeps an edit made while the pull was out, and applies the pull on top of the current state', async () => {
    const server = createFakeSupabase();
    const { phone, tablet } = await pair(server);
    clock += 1000;
    await tablet.editAndPush({ city: 'Salta' });

    const release = server.hold();
    const run = phone.engine.sync();
    await jest.advanceTimersByTimeAsync(0);
    clock += 1000;
    phone.edit((s) => ({ ...s, planItems: [...s.planItems, { id: 'mid', title: 'Mid-sync', goal: 'run', done: false }] }));
    release();
    await run;
    await phone.settle();

    expect(phone.state.city).toBe('Salta');
    expect(phone.state.planItems.map((p) => p.id)).toContain('mid');
    expect(server.rows('plan_items').find((p) => p.client_id === 'mid')).toMatchObject({ deleted_at: null, client_updated_at: iso(clock) });
  });

  it('reads every row, however many share a timestamp', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    for (let i = 0; i < 1200; i++) {
      server.seed('feed_events', { user_id: 'user-1', card_id: `bulk-${i}`, event: 'hidden', goal_ref: null, card_type: null, payload: {}, client_updated_at: '2026-12-13T12:00:00+00:00' });
    }
    // One statement writes them all: the same updated_at on every row.
    for (const row of server.rows('feed_events')) if (String(row.card_id).startsWith('bulk-')) row.updated_at = '2026-12-13T15:30:00.000000+00:00';
    const tablet = device(server, { user: phone.client.auth.user() });
    await tablet.open();
    expect(Object.keys(tablet.state.less)).toHaveLength(1202);
    await phone.engine.sync();
    expect(Object.keys(phone.state.less)).toHaveLength(1202);
  });

  it('cleans what it pulls, and leaves a row this build cannot draw alone on the server', async () => {
    const server = createFakeSupabase();
    const clean = (s: Persisted) => migrate(s, 1);
    const phone = device(server, { state: sampleState(), sanitize: clean });
    await phone.open();
    const boardId = server.rows('boards')[0].id;
    server.seed('goals', { user_id: 'user-1', board_id: boardId, client_id: 'walk-the-camino', taxonomy_id: 'walk-the-camino', custom_text: null, source: 'text', position: 3, meta: {}, client_updated_at: iso(clock + 500) });

    clock += 1000;
    await phone.engine.sync();
    await phone.editAndPush({ city: 'Salta' });
    const tablet = device(server, { user: phone.client.auth.user(), sanitize: clean });
    await tablet.open();
    await tablet.editAndPush({ remDays: 3 });

    for (const dev of [phone, tablet]) expect(dev.state.goalIds).toEqual(['tango', 'paris', 'run']);
    expect(server.rows('goals').find((g) => g.client_id === 'walk-the-camino')).toMatchObject({ deleted_at: null, client_updated_at: iso(T0 + 500) });
  });
});

describe('offline', () => {
  it('keeps the edit, records it as pending, and sends it when a later run succeeds', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();

    server.offline = true;
    clock += 1000;
    const editedAt = clock;
    await expect(phone.editAndPush((s) => ({ ...s, goalIds: [...s.goalIds, 'cook'], board: [...s.board, tile('cook')] }))).resolves.toBeUndefined();
    expect(phone.status()).toMatchObject({ status: 'offline', account: 'guest', pending: true, reason: 'No connection' });
    expect(phone.state.goalIds).toContain('cook');
    expect(phone.meta()).toMatchObject({ pending: true });
    expect(phone.meta().rows['goals:cook']).toEqual({ at: editedAt, h: expect.any(String), dirty: true });
    expect(alive(server, 'goals')).toHaveLength(3);

    // Still down at the first retry (2 s), back for the second (4 s more).
    await jest.advanceTimersByTimeAsync(2000);
    expect(phone.status().status).toBe('offline');
    clock += 60_000;
    server.offline = false;
    await jest.advanceTimersByTimeAsync(3999);
    expect(alive(server, 'goals')).toHaveLength(3);
    await jest.advanceTimersByTimeAsync(1);
    await phone.engine.flush();

    expect(phone.status()).toMatchObject({ status: 'synced', pending: false });
    expect(phone.status().reason).toBeUndefined();
    // Sent with the time of the edit, not of the retry.
    expect(server.rows('goals').find((g) => g.client_id === 'cook')).toMatchObject({ deleted_at: null, client_updated_at: iso(editedAt) });
    expect(phone.meta()).toMatchObject({ pending: false });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('survives a restart while offline: the pending edit is in the notes', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    server.offline = true;
    clock += 1000;
    const editedAt = clock;
    await phone.editAndPush({ name: 'Anna' });
    phone.engine.stop();

    clock += 3_600_000;
    server.offline = false;
    const restarted = device(server, { state: phone.state, store: phone.store, user: phone.client.auth.user() });
    await restarted.open();
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Anna', client_updated_at: iso(editedAt) });
    expect(restarted.status()).toMatchObject({ status: 'synced', pending: false });
  });

  it('starts offline with no session, then signs in and migrates when the network is back', async () => {
    const server = createFakeSupabase();
    server.offline = true;
    const phone = device(server, { state: sampleState() });
    await phone.open();
    expect(phone.status()).toMatchObject({ status: 'offline', account: 'none' });
    expect(server.calls).toEqual([]);

    server.offline = false;
    await jest.advanceTimersByTimeAsync(2000);
    await phone.engine.flush();
    expect(phone.status()).toMatchObject({ status: 'synced', account: 'guest' });
    expect(alive(server, 'goals')).toHaveLength(3);
  });

  it('reports a database error, keeps the work, and finishes on a later run', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    clock += 1000;
    server.failNext(1, { message: 'new row violates row-level security policy', code: '42501' });
    await phone.editAndPush({ name: 'Anna', remDays: 4 });
    expect(phone.status()).toMatchObject({ status: 'error', pending: true, reason: 'new row violates row-level security policy' });
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Ana' });

    await expect(phone.engine.sync()).resolves.toBeUndefined();
    expect(phone.status()).toMatchObject({ status: 'synced', pending: false });
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Anna' });
  });

  it('picks up where a half-finished first push stopped', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    // The board and the profile go up, then the connection drops.
    server.failWhen((call) => call.table === 'goals' && call.op === 'upsert', { message: 'TypeError: fetch failed' });
    await phone.open();
    expect(phone.status().status).toBe('offline');
    expect(server.rows('profiles')).toHaveLength(1);
    expect(server.rows('goals')).toHaveLength(0);
    expect(server.rows('pins')).toHaveLength(0);
    expect(phone.meta()).toMatchObject({ userId: 'user-1', ready: false, pending: true });

    await phone.engine.sync();
    expect(phone.status()).toMatchObject({ status: 'synced', pending: false });
    expect(server.rows('pins')).toHaveLength(3);
    expect(server.rows('feed_events')).toHaveLength(4);
    expect(server.rows('boards')).toHaveLength(1);
    expect(phone.state).toEqual(sampleState());
  });
});

describe('one run at a time', () => {
  it('folds sync requests made during a run into one follow-up run', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    const before = pulls(server);

    const release = server.hold();
    const first = phone.engine.sync();
    const second = phone.engine.sync();
    const third = phone.engine.sync();
    const fourth = phone.engine.sync();
    await jest.advanceTimersByTimeAsync(0);
    expect(pulls(server) - before).toBe(1);
    release();
    await Promise.all([first, second, third, fourth]);

    expect(pulls(server) - before).toBe(2);
    await phone.engine.flush();
    expect(pulls(server) - before).toBe(2);
  });

  it('sends an edit made during a run in the follow-up, not in parallel', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    clock += 1000;
    phone.edit({ name: 'Anna' });
    const release = server.hold();
    const run = phone.engine.flush();
    await jest.advanceTimersByTimeAsync(0);
    clock += 1000;
    phone.edit({ name: 'Annabel' });
    const follow = phone.engine.flush();
    release();
    await Promise.all([run, follow]);
    const sent = server.calls.filter((call) => call.table === 'profiles' && call.op === 'upsert').map((call) => call.rows?.[0].name);
    expect(sent).toEqual(['Ana', 'Anna', 'Annabel']);
    expect(server.rows('profiles')[0]).toMatchObject({ name: 'Annabel', client_updated_at: iso(clock) });
  });
});

describe('subscription', () => {
  it('reads the user\'s row and never writes the table', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: { ...sampleState(), subscription: { status: 'trial', planId: 'annual', startedAt: '2026-12-13T09:30:00.000Z', trialEndsAt: '2026-12-20T09:30:00.000Z' } } });
    await phone.open();
    expect(phone.status().subscription).toBeNull();

    server.seed('subscription_status', { user_id: 'user-1', status: 'trial', plan_id: 'annual', trial_ends_at: '2026-12-20T12:00:00+00:00' });
    server.seed('subscription_status', { user_id: 'someone-else', status: 'active', plan_id: 'monthly' });
    await phone.engine.sync();
    expect(phone.status().subscription).toMatchObject({ user_id: 'user-1', status: 'trial', plan_id: 'annual' });

    await phone.editAndPush({ selectedPlan: 'annual', subscription: { status: 'none' } });
    await phone.engine.sync();
    expect(server.calls.filter((call) => call.table === 'subscription_status' && call.op !== 'select')).toEqual([]);
    expect(server.rows('subscription_status').find((row) => row.user_id === 'user-1')).toMatchObject({ status: 'trial' });
    // The local subscription is not a synced field either.
    expect(JSON.stringify(writes(server))).not.toMatch(/T09:30:00|trialEndsAt/);
  });
});

describe('reset', () => {
  it('clears the notes, signs out, and the next sync starts as a new guest', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    await phone.engine.reset();

    expect(phone.store.data.has(SYNC_META_KEY)).toBe(false);
    expect(phone.client.auth.user()).toBeNull();
    expect(phone.status()).toMatchObject({ status: 'local-only', account: 'none', pending: false, subscription: null });

    phone.edit(() => ({ ...defaults }));
    await phone.settle();
    expect(phone.client.auth.user()?.id).toBe('user-2');
    expect(phone.meta()).toMatchObject({ userId: 'user-2', ready: true });
    // The first user's rows are untouched: no tombstones from the cleared state.
    expect(alive(server, 'goals').filter((g) => g.user_id === 'user-1')).toHaveLength(3);
    expect(server.rows('profiles').map((p) => [p.id, p.name])).toEqual([['user-1', 'Ana'], ['user-2', defaults.name]]);
  });

  it('lets a run that was out finish without writing its notes back', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    await phone.open();
    const release = server.hold();
    const run = phone.engine.sync();
    await jest.advanceTimersByTimeAsync(0);
    const reset = phone.engine.reset();
    release();
    await Promise.all([run, reset]);
    expect(phone.store.data.has(SYNC_META_KEY)).toBe(false);
    expect(phone.client.auth.user()).toBeNull();
    expect(phone.status().status).toBe('local-only');
  });
});

describe('listeners', () => {
  it('hears every status change and stops when unsubscribed', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    const seen: string[] = [];
    const stop = phone.engine.subscribe(() => seen.push(phone.status().status));
    await phone.open();
    expect(seen).toEqual(['syncing', 'synced']);
    stop();
    await phone.engine.sync();
    expect(seen).toEqual(['syncing', 'synced']);
  });

  it('does not count a pull as taken in when it comes back after stop', async () => {
    const server = createFakeSupabase();
    const { phone, tablet } = await pair(server);
    clock += 1000;
    await tablet.editAndPush({ city: 'Salta' });

    const release = server.hold();
    const run = phone.engine.sync();
    await jest.advanceTimersByTimeAsync(0);
    phone.engine.stop();
    release();
    await run;
    expect(phone.state.city).toBe('Mendoza');
    expect(phone.applied).toBe(0);

    // The next start reads it again instead of sending the old city over it.
    const again = device(server, { state: phone.state, store: phone.store, user: phone.client.auth.user() });
    await again.open();
    expect(again.state.city).toBe('Salta');
    expect(server.rows('profiles')[0]).toMatchObject({ city: 'Salta' });
    expect(jest.getTimerCount()).toBe(1); // only the pause after the applied change
  });

  it('does nothing before start and after stop', async () => {
    const server = createFakeSupabase();
    const phone = device(server, { state: sampleState() });
    phone.engine.stateChanged(phone.state);
    await phone.engine.sync();
    expect(server.calls).toEqual([]);
    await phone.open();
    phone.engine.stop();
    const before = server.calls.length;
    phone.edit({ name: 'Anna' });
    await phone.settle();
    await phone.engine.sync();
    expect(server.calls).toHaveLength(before);
  });
});
