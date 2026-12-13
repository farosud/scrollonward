/**
 * Link unfurling: oEmbed where there is one, the page's OpenGraph tags where
 * we are allowed to read them, and otherwise a clean card made from the URL
 * alone. Never throws and always returns something worth showing.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { UnfurlService } from '../types';
import { normalizeUrl, noteCard, oEmbedEndpoint, parseOEmbed, parseOpenGraph, plainCard, type NormalizedUrl, type Unfurled } from './parse';

export const SAMPLE_LINK = 'https://www.instagram.com/reel/C9tAnGo2027/';

/**
 * The offline unfurl: a demo fixture for the sample reel (source "mock"), and
 * for anything else the clean card the URL alone gives (source "fallback").
 */
export const mockUnfurl: UnfurlService = {
  async unfurl(url) {
    const n = normalizeUrl(url);
    if (!n) return noteCard(url);
    if (n.url === SAMPLE_LINK) {
      return { ...plainCard(n), title: 'Couple dancing tango at a milonga, live bandoneon', quality: 'rich', source: 'mock' };
    }
    return plainCard(n);
  },
};

type CacheEntry = { at: number; value: Unfurled };

export type UnfurlOptions = {
  fetch?: typeof fetch;
  fallback?: UnfurlService;
  timeoutMs?: number;
  ttlMs?: number;
  now?: () => number;
  /** Providers never fetched, whatever the platform. */
  skip?: string[];
  /**
   * True in a browser. Only oEmbed endpoints that send CORS headers are called
   * (YouTube, TikTok, Vimeo, Spotify); pages are never fetched, because
   * Instagram, Facebook, X and nearly every article site block the read.
   */
  corsLimited?: boolean;
  storage?: Pick<typeof AsyncStorage, 'getItem' | 'setItem'> | null;
};

/** v2: cards gained platform, kind, domain and quality. Older entries are simply never read. */
export const UNFURL_CACHE_PREFIX = 'scrollonward:unfurl:v2:';

export function createUnfurlService(opts: UnfurlOptions = {}): UnfurlService {
  const {
    fallback = mockUnfurl,
    timeoutMs = 6000,
    ttlMs = 24 * 3600_000,
    now = Date.now,
    skip = [],
    corsLimited = false,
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

  /** Null when there is nothing to fetch, or nothing we may fetch from here. */
  function plan(n: NormalizedUrl): (() => Promise<Unfurled | null>) | null {
    if (skip.includes(n.provider) || n.url === SAMPLE_LINK) return null;
    const endpoint = oEmbedEndpoint(n);
    if (endpoint) return async () => parseOEmbed(await (await get(endpoint)).json(), n);
    if (corsLimited) return null;
    return async () => parseOpenGraph(await (await get(n.url)).text(), n);
  }

  return {
    async unfurl(url) {
      const n = normalizeUrl(url);
      if (!n) return fallback.unfurl(url);
      const read = plan(n);
      // Known to be unreadable from here: no request, no console noise, straight to the clean card.
      if (!read) return fallback.unfurl(n.url).then((card) => withHints(card, n));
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
        const value = await read();
        // Only real previews are cached: a URL-only card costs nothing to rebuild.
        if (value && value.quality === 'rich') {
          const entry = { at: now(), value };
          memory.set(n.url, entry);
          storage?.setItem(key, JSON.stringify(entry)).catch(() => undefined);
          return value;
        }
      } catch {
        // Network error, timeout, CORS on web, bad JSON: fall through to the fallback.
      }
      return fallback.unfurl(n.url).then((card) => withHints(card, n));
    },
  };
}

/**
 * The canonical URL drops things the pasted one said, like the account in
 * instagram.com/<user>/reel/<id>. A URL-only card is rebuilt from what was pasted.
 */
function withHints(card: Unfurled, n: NormalizedUrl): Unfurled {
  return card.quality === 'fallback' ? { ...plainCard(n), source: card.source } : card;
}
