/**
 * Persistence. One JSON document under a versioned key, with a migrate step,
 * a safe fallback when the stored JSON is corrupt, and debounced writes.
 * Works in Expo Go and on web (AsyncStorage is localStorage there).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

/** 2: the subscription is the domain's `SubscriptionState`, and `futureYouGoals` exists. See `migrate`. */
export const SCHEMA_VERSION = 2;
export const STORAGE_KEY = 'scrollonward:v1';
/** The key the first demo wrote: a bare state object with no version. */
export const LEGACY_KEY = 'scrollonward.demo.v1';
export const WRITE_DELAY_MS = 250;

export type Envelope = { version: number; savedAt: number; state: unknown };

export type Migrate<T> = (stored: unknown, fromVersion: number) => T;

/**
 * Reads the stored state. Never throws: missing, corrupt or newer-than-us data
 * all come back as `migrate(null, 0)`, the defaults.
 */
export async function loadState<T>(migrate: Migrate<T>): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const env = JSON.parse(raw) as Partial<Envelope> | null;
      if (env && typeof env === 'object' && typeof env.version === 'number' && env.version <= SCHEMA_VERSION) {
        return migrate(env.state, env.version);
      }
      return migrate(null, 0);
    }
    const legacy = await AsyncStorage.getItem(LEGACY_KEY);
    if (legacy) return migrate(JSON.parse(legacy), 0);
  } catch {
    // Corrupt JSON or a storage error: start clean rather than crash.
  }
  return migrate(null, 0);
}

export async function saveState(state: unknown, now = Date.now()): Promise<void> {
  const env: Envelope = { version: SCHEMA_VERSION, savedAt: now, state };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(env));
}

export async function clearState(): Promise<void> {
  await AsyncStorage.multiRemove([STORAGE_KEY, LEGACY_KEY]);
}

/** Collects quick changes into one write. `flush` writes now, `cancel` drops the pending write. */
export function createWriter(delayMs = WRITE_DELAY_MS) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { state: unknown } | null = null;
  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!pending) return;
    const { state } = pending;
    pending = null;
    await saveState(state).catch(() => undefined);
  };
  return {
    schedule(state: unknown) {
      pending = { state };
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    flush,
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = null;
    },
  };
}
