/** The content and places services the registry hands to screens, backed by the engine and its adapters. */
import { resolveCity } from '@/src/services/content/city';
import { resolveGoal } from '@/src/services/content/goals';
import { selectAdapters, type AdapterDeps, type ContentEnv } from '@/src/services/content/adapters/select';
import type { FeedTextSource, SourceAdapter } from '@/src/services/content/types';
import type { ContentService, FeedContentService, PlacesService } from '@/src/services/types';

import { artGoal, toFeedItem } from './cards';
import { createFeedEngine, decodeCursor, encodeCursor, type FeedEngine } from './engine';

export type EngineServiceOptions = {
  env?: ContentEnv;
  /** Overrides the line-up `selectAdapters(env)` would pick. */
  adapters?: SourceAdapter[];
  seed?: number | string;
  now?: () => number;
  deps?: AdapterDeps;
  /** AI text for tips and recaps, when AI is on. Read from memory only: the feed never waits for it. */
  text?: FeedTextSource;
  /** Used only if the engine itself throws, so the feed still never ends. */
  fallbackContent?: ContentService;
  fallbackPlaces?: PlacesService;
};

export function createEngineServices(opts: EngineServiceOptions = {}): { engine: FeedEngine; content: FeedContentService; places: PlacesService } {
  const now = opts.now ?? Date.now;
  const adapters = opts.adapters ?? selectAdapters(opts.env ?? {}, { ...opts.deps, text: opts.text ?? opts.deps?.text });
  const engine = createFeedEngine({ adapters, seed: opts.seed, now, text: opts.text });
  // Explore opens a new session for every goal and kind it filters by. They live in an engine of
  // their own (same sources, same card ids), so browsing never pushes the feed's session out of memory.
  const browse = createFeedEngine({ adapters, seed: opts.seed, now, text: opts.text });

  const content: FeedContentService = {
    async feedPage({ goalIds, cursor, limit, local, city, locale, only }) {
      try {
        const page = await (only ? browse : engine).page({ goals: goalIds, cursor, limit, local, city, locale, only });
        return { items: page.items.map(toFeedItem), nextCursor: page.nextCursor };
      } catch (error) {
        if (!opts.fallbackContent) throw error;
        // Should not happen. If it does, the first demo sequence keeps the feed going, with ids of its own.
        const start = decodeCursor(cursor)?.pos ?? 0;
        const page = await opts.fallbackContent.feedPage({ goalIds: goalIds.map((g) => artGoal(resolveGoal(g))), cursor: start, limit, local });
        const all = page.items as Awaited<ReturnType<FeedContentService['feedPage']>>['items'];
        const items = all.filter((item) => !only || only.includes(item.type)).map((item) => ({ ...item, id: `fb-${item.id}` }));
        return { items, nextCursor: encodeCursor('fallback', start + all.length) };
      }
    },
  };

  const places: PlacesService = {
    async nearby({ goalId, city, limit = 3 }) {
      const source = adapters.find((a) => a.kind === 'places');
      try {
        const res = await source?.fetch({ goal: resolveGoal(goalId), city: resolveCity(city), locale: 'en', now: now(), limit });
        const found = (res?.items ?? []).flatMap((i) => (i.place ? [i.place] : [])).slice(0, limit);
        if (found.length || !opts.fallbackPlaces) return found;
      } catch (error) {
        if (!opts.fallbackPlaces) throw error;
      }
      return opts.fallbackPlaces.nearby({ goalId, city, limit });
    },
  };

  return { engine, content, places };
}
