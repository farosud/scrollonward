/**
 * The whole backend service over the real supabase-js client, with only
 * `fetch` replaced: what actually goes on the wire. The other suites use an
 * in-memory fake of the client; this one checks that the calls the engine
 * makes are ones the real library turns into the right requests, and that a
 * session already in storage is the one used. No network: fetch is a stub.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Persisted } from '@/src/state/schema';
import { sampleState } from '@/src/testing/backendFixtures';

const REF = 'abcdefghijklmnopqrst';
const KEY = 'sb_publishable_test_only';
const USER = '7b1c9a52-3f0e-4c1d-9a57-2f6f0c7e1a11';
const SESSION_KEY = `sb-${REF}-auth-token`;

type Sent = { method: string; path: string; query: URLSearchParams; headers: Headers; body: unknown };
type Row = Record<string, unknown>;

let sent: Sent[] = [];
let tables: Record<string, Row[]> = {};
let anonymousSignIns = false;
let tick = 0;
const realFetch = globalThis.fetch;

const json = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Enough of PostgREST and GoTrue for the requests sync makes. */
async function serve(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  const method = (init.method ?? 'GET').toUpperCase();
  const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
  sent.push({ method, path: url.pathname, query: url.searchParams, headers: new Headers(init.headers), body });

  if (url.pathname === '/auth/v1/signup') {
    if (!anonymousSignIns) return json(422, { code: 422, error_code: 'anonymous_provider_disabled', msg: 'Anonymous sign-ins are disabled' });
    return json(400, { code: 400, msg: 'not in this test' });
  }
  if (url.pathname.startsWith('/auth/')) return json(400, { code: 400, msg: 'unexpected auth request' });

  const table = url.pathname.replace('/rest/v1/', '');
  const rows = (tables[table] ??= []);
  const matches = (row: Row) =>
    [...url.searchParams].every(([column, filter]) => {
      if (['select', 'order', 'limit', 'on_conflict', 'columns'].includes(column)) return true;
      const cut = filter.indexOf('.');
      const op = filter.slice(0, cut);
      const value = filter.slice(cut + 1);
      if (op === 'eq') return String(row[column]) === value;
      if (op === 'gt') return String(row[column]) > value;
      if (op === 'gte') return String(row[column]) >= value;
      if (op === 'in') return value.slice(1, -1).split(',').map((v) => v.replace(/^"|"$/g, '')).includes(String(row[column]));
      throw new Error(`filter not in this stub: ${column}=${filter}`);
    });
  const stamp = () => `2026-12-13T15:00:00.${String(++tick).padStart(6, '0')}+00:00`;

  if (method === 'GET') return json(200, rows.filter(matches));
  if (method === 'POST') {
    const keys = (url.searchParams.get('on_conflict') ?? '').split(',');
    for (const row of body as Row[]) {
      const old = rows.find((r) => keys.every((key) => r[key] === row[key]));
      if (old) Object.assign(old, row, { updated_at: stamp() });
      else rows.push({ id: `${table}-${rows.length + 1}`, ...row, updated_at: stamp() });
    }
    return json(201, null);
  }
  if (method === 'PATCH') {
    for (const row of rows.filter(matches)) Object.assign(row, body, { updated_at: stamp() });
    return new Response(null, { status: 204 });
  }
  return json(405, { message: 'method not in this stub' });
}

/** A session as supabase-js stores it: here an email account that signed in earlier. */
function storedSession() {
  const part = (value: object) => globalThis.btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: USER, role: 'authenticated', exp: expiresAt })}.signature`,
    refresh_token: 'refresh-token-for-tests',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    user: { id: USER, aud: 'authenticated', role: 'authenticated', email: 'ana@example.com', is_anonymous: false, app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' },
  };
}

/** Fresh modules (the client and the registry are singletons), with the backend configured. */
function load() {
  let modules!: { client: typeof import('../client'); service: typeof import('../service') };
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports -- a fresh module registry needs require */
    modules = { client: require('../client'), service: require('../service') };
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  return modules;
}

const rest = (method: string, table: string) => sent.filter((s) => s.method === method && s.path === `/rest/v1/${table}`);
let cleanup: (() => void)[] = [];

beforeEach(async () => {
  sent = [];
  tables = {};
  tick = 0;
  anonymousSignIns = false;
  await AsyncStorage.clear();
  process.env.EXPO_PUBLIC_SUPABASE_URL = `https://${REF}.supabase.co`;
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = KEY;
  globalThis.fetch = jest.fn(serve) as unknown as typeof fetch;
});

afterEach(async () => {
  for (const stop of cleanup) stop();
  cleanup = [];
  globalThis.fetch = realFetch;
  delete process.env.EXPO_PUBLIC_SUPABASE_URL;
  delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
});

function start(state: Persisted) {
  const { client, service } = load();
  const backend = service.createBackendService();
  let current = state;
  const stop = backend.start((update) => {
    current = update(current);
    backend.stateChanged(current);
  });
  cleanup.push(stop, () => {
    void client.getBackendClient()?.auth.stopAutoRefresh();
    client.resetBackendClient();
  });
  backend.stateChanged(current);
  return {
    backend,
    state: () => current,
    edit(next: Persisted) {
      current = next;
      backend.stateChanged(current);
    },
  };
}

describe('with a session already stored (email account)', () => {
  let session: ReturnType<typeof storedSession>;
  beforeEach(async () => {
    session = storedSession();
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
  });

  it('uses it: no sign-in request, even though anonymous sign-ins are disabled', async () => {
    const { backend } = start(sampleState());
    await backend.sync();
    expect(backend.getStatus()).toMatchObject({ status: 'synced', account: 'account', pending: false });
    expect(sent.filter((s) => s.path.startsWith('/auth/'))).toEqual([]);
    // Every request is the user's own: their token, and the publishable key.
    expect(sent.length).toBeGreaterThan(0);
    for (const request of sent) {
      expect(request.headers.get('apikey')).toBe(KEY);
      expect(request.headers.get('authorization')).toBe(`Bearer ${session.access_token}`);
    }
  });

  it('migrates the local board with upserts on the unique keys, the board first', async () => {
    const { backend } = start(sampleState());
    await backend.sync();

    const posts = sent.filter((s) => s.method === 'POST');
    expect(posts.map((s) => [s.path.replace('/rest/v1/', ''), s.query.get('on_conflict')])).toEqual([
      ['boards', 'user_id,client_id'],
      ['profiles', 'id'],
      ['goals', 'user_id,client_id'],
      ['pins', 'user_id,client_id'],
      ['plan_items', 'user_id,client_id'],
      ['feed_events', 'user_id,card_id,event'],
    ]);
    for (const post of posts) expect(post.headers.get('prefer')).toContain('resolution=merge-duplicates');

    expect(tables.profiles).toEqual([expect.objectContaining({ id: USER, name: 'Ana', locale: 'es' })]);
    expect(tables.boards).toEqual([expect.objectContaining({ user_id: USER, client_id: 'main' })]);
    expect(tables.goals.map((g) => [g.client_id, g.board_id, g.user_id, g.deleted_at])).toEqual([
      ['tango', 'boards-1', USER, null],
      ['paris', 'boards-1', USER, null],
      ['run', 'boards-1', USER, null],
    ]);
    expect(tables.pins).toHaveLength(3);
    expect(tables.plan_items).toHaveLength(2);
    expect(tables.feed_events.map((e) => e.event)).toEqual(['saved', 'saved', 'hidden', 'hidden']);
    // The subscription table is only ever read.
    expect(rest('GET', 'subscription_status').length).toBeGreaterThan(0);
    expect(sent.filter((s) => s.path === '/rest/v1/subscription_status' && s.method !== 'GET')).toEqual([]);
  });

  it('pulls by owner, after the cursor, oldest first', async () => {
    const { backend } = start(sampleState());
    await backend.sync();
    const first = rest('GET', 'goals')[0];
    expect(first.query.get('user_id')).toBe(`eq.${USER}`);
    expect(first.query.get('updated_at')).toBeNull();
    expect(first.query.get('order')).toBe('updated_at.asc,id.asc');
    expect(first.query.get('limit')).toBe('500');
    expect(rest('GET', 'profiles')[0].query.get('id')).toBe(`eq.${USER}`);

    await backend.sync();
    const goals = rest('GET', 'goals');
    const cursor = String(tables.goals[tables.goals.length - 1].updated_at);
    expect(goals[goals.length - 1].query.get('updated_at')).toBe(`gt.${cursor}`);
  });

  it('sends a removed goal as a tombstone: an update of deleted_at, not a delete', async () => {
    const app = start(sampleState());
    await app.backend.sync();
    const before = sent.length;
    const state = app.state();
    app.edit({ ...state, goalIds: state.goalIds.filter((id) => id !== 'paris'), board: state.board.filter((b) => b.goalId !== 'paris'), saved: state.saved.slice(1) });
    await app.backend.sync();

    const after = sent.slice(before);
    expect(after.filter((s) => s.method === 'DELETE')).toEqual([]);
    const patches = after.filter((s) => s.method === 'PATCH');
    expect(patches.map((s) => s.path.replace('/rest/v1/', '')).sort()).toEqual(['feed_events', 'goals', 'pins']);
    const goal = patches.find((s) => s.path.endsWith('/goals'))!;
    expect(goal.query.get('user_id')).toBe(`eq.${USER}`);
    expect(goal.query.get('client_id')).toBe('in.(paris)');
    expect(Object.keys(goal.body as object).sort()).toEqual(['client_updated_at', 'deleted_at']);
    const event = patches.find((s) => s.path.endsWith('/feed_events'))!;
    expect(event.query.get('event')).toBe('eq.saved');
    expect(event.query.get('card_id')).toBe('in.(tidbit:paris:9)');

    expect(tables.goals.map((g) => [g.client_id, g.deleted_at === null, g.position])).toEqual([
      ['tango', true, 0],
      ['paris', false, 1],
      ['run', true, 1],
    ]);
    expect(app.backend.getStatus()).toMatchObject({ status: 'synced', pending: false });
  });

  it('restores into a pristine install from what the server holds', async () => {
    const first = start(sampleState());
    await first.backend.sync();
    for (const stop of cleanup.splice(0)) stop();

    // A new install of the same account: only the session is stored.
    await AsyncStorage.clear();
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
    const { defaults } = jest.requireActual<typeof import('@/src/state/schema')>('@/src/state/schema');
    const posts = sent.filter((s) => s.method !== 'GET').length;
    const second = start(defaults);
    await second.backend.sync();
    expect({ ...second.state(), subscription: null }).toEqual({ ...sampleState(), subscription: null });
    expect(sent.filter((s) => s.method !== 'GET')).toHaveLength(posts);
  });
});

describe('with no session stored', () => {
  it('asks to sign in anonymously, and a 422 "disabled" leaves it local-only with nothing sent', async () => {
    const { backend } = start(sampleState());
    await expect(backend.sync()).resolves.toBeUndefined();
    expect(backend.getStatus()).toMatchObject({ status: 'local-only', account: 'none', reason: 'Anonymous sign-ins are disabled for this project' });
    expect(sent.filter((s) => s.path === '/auth/v1/signup').length).toBeGreaterThan(0);
    expect(sent.filter((s) => s.path.startsWith('/rest/'))).toEqual([]);
    expect(await AsyncStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('is offline, not broken, when the request never gets out', async () => {
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const { backend } = start(sampleState());
    await expect(backend.sync()).resolves.toBeUndefined();
    expect(backend.getStatus()).toMatchObject({ status: 'offline', account: 'none', reason: 'No connection' });
  });
});
