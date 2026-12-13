/** Which adapter backs each source. The only place that looks at API keys. */
import type { FeedTextSource, SourceAdapter } from '../types';
import { createEventsAdapter } from './events';
import type { FetchLike } from './http';
import { createGooglePlacesAdapter, createMockPlaces } from './places';
import { createTipsAdapter } from './tips';
import { createMockYouTube, createYouTubeAdapter } from './youtube';

export type ContentEnv = {
  EXPO_PUBLIC_YOUTUBE_API_KEY?: string;
  EXPO_PUBLIC_GOOGLE_PLACES_API_KEY?: string;
};

export type AdapterDeps = {
  fetch?: FetchLike;
  timeoutMs?: number;
  /** AI text for the tips source, when AI is on. It answers from memory only, so it adds no waiting and no request of this adapter's own. */
  text?: FeedTextSource;
};

/**
 * A live adapter that cannot fail: any error, timeout or empty first page is
 * answered by the mock for that request. Once a goal's stream has moved to the
 * mock it stays there (its cursor says so), so pages never mix up.
 */
export function failSoft(live: SourceAdapter, mock: SourceAdapter): SourceAdapter {
  const fromMock = async (req: Parameters<SourceAdapter['fetch']>[0], cursor?: string) => {
    const res = await mock.fetch({ ...req, cursor });
    return { ...res, cursor: res.cursor === undefined ? undefined : `m:${res.cursor}` };
  };
  return {
    ...live,
    async fetch(req) {
      if (req.cursor?.startsWith('m:')) return fromMock(req, req.cursor.slice(2));
      const first = req.cursor === undefined;
      try {
        const res = await live.fetch({ ...req, cursor: req.cursor?.slice(2) });
        if (first && !res.items.length) return fromMock(req);
        return { ...res, cursor: res.cursor === undefined ? undefined : `l:${res.cursor}` };
      } catch {
        return fromMock(req);
      }
    },
  };
}

const key = (value: string | undefined) => (value ?? '').trim();

/**
 * Pure: the same env always gives the same line-up. No key, no network.
 * Order is stable: lessons, places, events, text.
 */
export function selectAdapters(env: ContentEnv, deps: AdapterDeps = {}): SourceAdapter[] {
  const youtube = key(env.EXPO_PUBLIC_YOUTUBE_API_KEY);
  const places = key(env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY);
  const { text, ...http } = deps;
  return [
    youtube ? failSoft(createYouTubeAdapter({ apiKey: youtube, ...http }), createMockYouTube()) : createMockYouTube(),
    places ? failSoft(createGooglePlacesAdapter({ apiKey: places, ...http }), createMockPlaces()) : createMockPlaces(),
    createEventsAdapter(),
    createTipsAdapter({ text }),
  ];
}
