/**
 * A small in-memory cache: least recently used out first, every entry with its
 * own time to live. Memory only, so nothing a user typed is ever written to
 * disk, and it is gone when the app closes.
 */
export type TtlCache<T> = {
  /** The value, if it is there and still fresh. Reading it marks it as recently used. */
  get(key: string): T | undefined;
  set(key: string, value: T, ttlMs: number): void;
  delete(key: string): void;
  clear(): void;
  size(): number;
};

export function createTtlCache<T>(opts: { max?: number; now?: () => number } = {}): TtlCache<T> {
  const max = Math.max(1, opts.max ?? 200);
  const now = opts.now ?? Date.now;
  // A Map keeps insertion order: the first key is the least recently used.
  const entries = new Map<string, { value: T; expires: number }>();
  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expires <= now()) {
        entries.delete(key);
        return undefined;
      }
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    set(key, value, ttlMs) {
      entries.delete(key);
      if (ttlMs <= 0) return;
      entries.set(key, { value, expires: now() + ttlMs });
      while (entries.size > max) entries.delete(entries.keys().next().value as string);
    },
    delete: (key) => void entries.delete(key),
    clear: () => entries.clear(),
    size: () => entries.size,
  };
}
