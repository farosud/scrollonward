/** Link unfurling: oEmbed, then OpenGraph, then a plain card. Never throws. */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { UnfurlService } from '../types';
import { normalizeUrl, oEmbedEndpoint, parseOEmbed, parseOpenGraph, plainCard, type NormalizedUrl, type Unfurled } from './parse';

export const SAMPLE_LINK = 'https://www.instagram.com/reel/C9tAnGo2027/';

/** The offline unfurl: a demo fixture for the sample reel, a plain card for anything else. */
export const mockUnfurl: UnfurlService = {
  async unfurl(url) {
    const n = normalizeUrl(url);
    if (!n) return { url, provider: 'article', title: url, source: 'mock' };
    if (n.url === SAMPLE_LINK) {
      return { ...plainCard(n), title: 'Couple dancing tango at a milonga, live bandoneon', source: 'mock' };
    }
    return { ...plainCard(n), source: 'mock' };
  },
};

type CacheEntry = { at: number; value: Unfurled };

export type UnfurlOptions = {
  fetch?: typeof fetch;
  fallback?: UnfurlService;
  timeoutMs?: number;
  ttlMs?: number;
  now?: () => number;
  /** Providers never fetched (Instagram on web: its pages do not allow CORS). */
  skip?: string[];
  storage?: Pick<typeof AsyncStorage, 'getItem' | 'setItem'> | null;
};

export const UNFURL_CACHE_PREFIX = 'scrollonward:unfurl:v1:';

export function createUnfurlService(opts: UnfurlOptions = {}): UnfurlService {
  const {
    fallback = mockUnfurl,
    timeoutMs = 6000,
    ttlMs = 24 * 3600_000,
    now = Date.now,
    skip = [],
    storage = AsyncStorage,
  } = opts;
  const memory = new Map<string, CacheEntry>();
  const fresh = (e: CacheEntry | null | undefined) => (e && now() - e.at < ttlMs ? e.value : null);

  async function get(endpoint: string): Promise<Response> {
    const doFetch = opts.fetch ?? fetch;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await doFetch(endpoint, { signal: ctl.signal, headers: { Accept: 'application/json, text/html;q=0.9' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  async function read(n: NormalizedUrl): Promise<Unfurled | null> {
    if (skip.includes(n.provider)) return null;
    const endpoint = oEmbedEndpoint(n);
    if (endpoint) return parseOEmbed(await (await get(endpoint)).json(), n);
    return parseOpenGraph(await (await get(n.url)).text(), n);
  }

  return {
    async unfurl(url) {
      const n = normalizeUrl(url);
      if (!n) return fallback.unfurl(url);
      const hit = fresh(memory.get(n.url));
      if (hit) return hit;
      const key = UNFURL_CACHE_PREFIX + n.url;
      try {
        const stored = fresh(JSON.parse((await storage?.getItem(key)) ?? 'null') as CacheEntry | null);
        if (stored) {
          memory.set(n.url, { at: now(), value: stored });
          return stored;
        }
      } catch {
        // A broken cache entry is just a miss.
      }
      try {
        const value = await read(n);
        if (value) {
          const entry = { at: now(), value };
          memory.set(n.url, entry);
          storage?.setItem(key, JSON.stringify(entry)).catch(() => undefined);
          return value;
        }
      } catch {
        // Network error, timeout, CORS on web, bad JSON: fall through to the fallback.
      }
      return fallback.unfurl(n.url);
    },
  };
}
