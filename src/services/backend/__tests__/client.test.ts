/**
 * Configuration and the client: local-only with no env, lazy and single when
 * configured, never created where it cannot run. The Supabase library is
 * mocked: these tests are about whether, when and how it is asked for a client.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { defaults } from '@/src/state/schema';

const mockCreateClient = jest.fn();
jest.mock('@supabase/supabase-js', () => ({ createClient: (...args: unknown[]) => mockCreateClient(...args) }));

const URL_VAR = 'EXPO_PUBLIC_SUPABASE_URL';
const KEY_VAR = 'EXPO_PUBLIC_SUPABASE_ANON_KEY';
const saved = { url: process.env[URL_VAR], key: process.env[KEY_VAR] };
const realFetch = globalThis.fetch;
const fetchSpy = jest.fn(async () => {
  throw new Error('no network in tests');
});

/** A token shaped like a JWT (header.claims.signature, base64url) with these claims. Not a real key. */
function token(claims: Record<string, string>): string {
  const body = globalThis.btoa(JSON.stringify(claims)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `x.${body}.y`;
}

function setEnv(url?: string, key?: string) {
  if (url === undefined) delete process.env[URL_VAR];
  else process.env[URL_VAR] = url;
  if (key === undefined) delete process.env[KEY_VAR];
  else process.env[KEY_VAR] = key;
}

/** Fresh copies of the modules: the client and the registry are singletons. */
function load() {
  let modules!: {
    config: typeof import('../config');
    client: typeof import('../client');
    service: typeof import('../service');
    registry: typeof import('@/src/services/registry');
  };
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports -- a fresh module registry needs require */
    modules = {
      config: require('../config'),
      client: require('../client'),
      service: require('../service'),
      registry: require('@/src/services/registry'),
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  return modules;
}

const fakeAuth = () => ({
  startAutoRefresh: jest.fn(async () => undefined),
  stopAutoRefresh: jest.fn(async () => undefined),
  getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
  signInAnonymously: jest.fn(async () => ({ data: { session: null }, error: { message: 'Anonymous sign-ins are disabled', status: 422 } })),
  signOut: jest.fn(async () => ({ error: null })),
});

beforeEach(() => {
  mockCreateClient.mockReset();
  fetchSpy.mockClear();
  globalThis.fetch = fetchSpy as unknown as typeof fetch;
  setEnv();
});

afterAll(() => {
  globalThis.fetch = realFetch;
  setEnv(saved.url, saved.key);
});

describe('the test environment', () => {
  it('starts every test file with the backend env cleared, whatever the shell has set', () => {
    // jest.setup.js: a developer with the project configured still runs the suite local-only.
    expect(saved).toEqual({ url: undefined, key: undefined });
  });
});

describe('with no env vars', () => {
  it('is not configured: no client, no request', async () => {
    const { config, client, service } = load();
    expect(config.readBackendConfig()).toEqual({ configured: false, reason: 'Backend not configured' });
    expect(client.getBackendClient()).toBeNull();

    const backend = service.createBackendService();
    expect(backend.configured).toBe(false);
    const apply = jest.fn();
    const stop = backend.start(apply);
    backend.stateChanged(defaults);
    await backend.sync();
    await backend.reset();
    stop();
    expect(backend.getStatus()).toEqual({ status: 'local-only', account: 'none', reason: 'Backend not configured', pending: false, lastSyncedAt: null, subscription: null });
    expect(await backend.linkEmail('ana@example.com')).toEqual({ ok: false, reason: 'Backend not configured' });
    expect(await backend.linkApple('token')).toEqual({ ok: false, reason: 'Backend not configured' });

    expect(mockCreateClient).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('needs both: one alone is local-only', () => {
    setEnv('https://abc.supabase.co');
    expect(load().config.readBackendConfig().configured).toBe(false);
    setEnv(undefined, 'sb_publishable_abc');
    expect(load().config.readBackendConfig().configured).toBe(false);
    setEnv('   ', 'sb_publishable_abc');
    expect(load().config.readBackendConfig().configured).toBe(false);
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('is the registry default, so the app runs with no backend', () => {
    const { registry } = load();
    expect(registry.getServices().backend.configured).toBe(false);
    expect(registry.getServices().backend.getStatus().status).toBe('local-only');
  });
});

describe('the key', () => {
  it('takes a publishable key or an anon token', () => {
    const { config } = load();
    const anon = token({ role: 'anon' });
    expect(config.isPublicKey('sb_publishable_abc')).toBe(true);
    expect(config.isPublicKey(anon)).toBe(true);
  });

  it('refuses a key that is not public, and stays local-only', () => {
    const elevated = token({ role: 'service_role' });
    for (const key of ['sb_secret_abc', elevated]) {
      setEnv('https://abc.supabase.co', key);
      const { config, client } = load();
      expect(config.readBackendConfig()).toEqual({ configured: false, reason: 'Backend key is not a publishable key' });
      expect(client.getBackendClient()).toBeNull();
    }
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('refuses a URL that is not one', () => {
    setEnv('abc.supabase.co', 'sb_publishable_abc');
    expect(load().config.readBackendConfig()).toEqual({ configured: false, reason: 'Backend URL is not a valid address' });
  });
});

describe('configured', () => {
  beforeEach(() => {
    setEnv('https://abc.supabase.co/', 'sb_publishable_abc');
    mockCreateClient.mockImplementation(() => ({ auth: fakeAuth(), from: jest.fn() }));
  });

  it('makes the client on first use, once, with the session kept in AsyncStorage', () => {
    const { client, service } = load();
    service.createBackendService();
    expect(mockCreateClient).not.toHaveBeenCalled();

    const made = client.getBackendClient();
    expect(made).not.toBeNull();
    expect(client.getBackendClient()).toBe(made);
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient).toHaveBeenCalledWith('https://abc.supabase.co', 'sb_publishable_abc', {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    });
    client.resetBackendClient();
  });

  it('is not made during the static web render: no window', () => {
    const os = Platform.OS;
    const holder = globalThis as { window?: unknown };
    const window = holder.window;
    Platform.OS = 'web';
    delete holder.window;
    try {
      const { client, service } = load();
      expect(client.canRunBackend()).toBe(false);
      expect(client.getBackendClient()).toBeNull();
      const backend = service.createBackendService();
      expect(backend.configured).toBe(true);
      backend.start(jest.fn())();
      backend.stateChanged(defaults);
      expect(backend.getStatus().status).toBe('local-only');
      expect(mockCreateClient).not.toHaveBeenCalled();
    } finally {
      Platform.OS = os;
      holder.window = window;
    }
  });

  it('runs in a browser, and sends what is waiting when the page is left', () => {
    const os = Platform.OS;
    Platform.OS = 'web';
    const holder = globalThis as unknown as { window: { addEventListener?: unknown; removeEventListener?: unknown } };
    const { addEventListener, removeEventListener } = holder.window;
    const added = jest.fn();
    const removed = jest.fn();
    holder.window.addEventListener = added;
    holder.window.removeEventListener = removed;
    try {
      const { client, service } = load();
      expect(client.canRunBackend()).toBe(true);
      expect(client.getBackendClient()).not.toBeNull();
      const stop = service.createBackendService().start(jest.fn());
      expect(added).toHaveBeenCalledWith('pagehide', expect.any(Function));
      stop();
      expect(removed).toHaveBeenCalledWith('pagehide', added.mock.calls[0][1]);
      client.resetBackendClient();
    } finally {
      Platform.OS = os;
      holder.window.addEventListener = addEventListener;
      holder.window.removeEventListener = removeEventListener;
    }
  });

  it('starts the engine on start, and a disabled anonymous sign-in leaves it local-only', async () => {
    const { client, service } = load();
    const backend = service.createBackendService();
    const heard: string[] = [];
    backend.subscribe(() => heard.push(backend.getStatus().status));
    const stop = backend.start(jest.fn());
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    backend.stateChanged(defaults);
    await backend.sync();

    expect(backend.getStatus()).toMatchObject({ status: 'local-only', account: 'none', reason: 'Anonymous sign-ins are disabled for this project' });
    expect(heard).toEqual(['local-only']);
    const made = mockCreateClient.mock.results[0].value as { auth: ReturnType<typeof fakeAuth>; from: jest.Mock };
    expect(made.from).not.toHaveBeenCalled();
    stop();
    client.resetBackendClient();
  });
});
