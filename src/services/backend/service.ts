/**
 * The `backend` entry of the services registry: account and sync.
 *
 * Not configured (no env vars) it is a no-op that reports `local-only` and
 * never opens a connection. Configured, it makes the Supabase client and the
 * sync engine on `start`, which the app calls after its stored state has
 * loaded, so nothing is created while the static web export renders.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';

import { defaults, migrate, type Persisted } from '@/src/state/schema';
import { SCHEMA_VERSION } from '@/src/state/storage';

import { linkApple, linkEmail, type LinkResult } from './auth';
import { getBackendClient } from './client';
import { readBackendConfig } from './config';
import { LOCAL_ONLY, createSyncEngine, type BackendStatus, type DbTable, type StateUpdate, type SyncEngine } from './sync';

export type { BackendStatus, StateUpdate, SyncStatus } from './sync';
export type { LinkResult } from './auth';

export interface BackendService {
  /** False when the env vars are missing: local-only for good, on this build. */
  readonly configured: boolean;
  /**
   * Starts syncing once the stored state has loaded. `apply` receives every
   * change that came from the server, as a pure updater for the app's state.
   * Returns the function that stops it.
   */
  start(apply: (update: StateUpdate) => void): () => void;
  /** Tell it about every state after `start`. The first syncs at once, later ones after a short pause. */
  stateChanged(state: Persisted): void;
  /** Pull and push now. Never rejects. */
  sync(): Promise<void>;
  /** Forgets the sync notes and signs out on this device. Never rejects. */
  reset(): Promise<void>;
  getStatus(): BackendStatus;
  subscribe(listener: () => void): () => void;
  /** Turns the guest into an email account, keeping its user id and data. */
  linkEmail(email: string): Promise<LinkResult>;
  /** Sign in with Apple from an identity token. Needs Apple set up: see `auth.ts`. */
  linkApple(idToken: string, nonce?: string): Promise<LinkResult>;
}

export function createLocalOnlyBackend(reason = 'Backend not configured'): BackendService {
  const status: BackendStatus = { ...LOCAL_ONLY, reason };
  const off: LinkResult = { ok: false, reason };
  return {
    configured: false,
    start: () => () => undefined,
    stateChanged: () => undefined,
    sync: async () => undefined,
    reset: async () => undefined,
    getStatus: () => status,
    subscribe: () => () => undefined,
    linkEmail: async () => off,
    linkApple: async () => off,
  };
}

/** The backend for this build: Supabase when both env vars are set, the no-op otherwise. */
export function createBackendService(): BackendService {
  const read = readBackendConfig();
  if (!read.configured) return createLocalOnlyBackend(read.reason);

  let engine: SyncEngine | null = null;
  const waiting: BackendStatus = { ...LOCAL_ONLY, reason: 'Not started' };
  const off: LinkResult = { ok: false, reason: 'Not started' };
  const listeners = new Set<() => void>();

  const auth = () => getBackendClient()?.auth ?? null;
  const getEngine = (): SyncEngine | null => {
    if (engine) return engine;
    const client = getBackendClient();
    if (!client) return null;
    engine = createSyncEngine({
      // The engine names the few query-builder calls it makes. The real builder has them all,
      // but its generated types are too deep to compare, so only this one call is cast.
      client: { auth: client.auth, from: (table) => client.from(table as never) as unknown as DbTable },
      now: Date.now,
      storage: AsyncStorage,
      blank: defaults,
      // Server rows go through the same clean-up as stored state: only ids the screens can draw.
      sanitize: (state) => migrate(state, SCHEMA_VERSION),
    });
    engine.subscribe(() => {
      for (const listener of [...listeners]) listener();
    });
    return engine;
  };

  return {
    configured: true,
    start(apply) {
      const made = getEngine();
      if (!made) return () => undefined;
      made.start(apply);
      // Coming back to the front asks the server (and asks again to sign in, if that was refused);
      // leaving sends what is waiting.
      const sub = AppState.addEventListener('change', (next) => {
        if (next === 'active') void made.sync();
        else void made.flush();
      });
      // A closing tab: stamp and send what is waiting. If the request does not make it out,
      // the edit is in the notes (or found again from the stored state) and goes on the next start.
      const leave = () => void made.flush();
      const web = Platform.OS === 'web' && typeof window !== 'undefined';
      if (web) window.addEventListener('pagehide', leave);
      return () => {
        sub.remove();
        if (web) window.removeEventListener('pagehide', leave);
        made.stop();
      };
    },
    stateChanged: (state) => engine?.stateChanged(state),
    sync: async () => engine?.sync(),
    reset: async () => getEngine()?.reset(),
    getStatus: () => engine?.getStatus() ?? waiting,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async linkEmail(email) {
      const api = auth();
      if (!api) return off;
      const result = await linkEmail(api, email);
      if (result.ok) void engine?.sync();
      return result;
    },
    async linkApple(idToken, nonce) {
      const api = auth();
      if (!api) return off;
      const result = await linkApple(api, idToken, nonce);
      if (result.ok) void engine?.sync();
      return result;
    },
  };
}
