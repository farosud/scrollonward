/** The content and places services the registry hands to screens, backed by the engine and its adapters. */
import { resolveCity } from '@/src/services/content/city';
import { resolveGoal } from '@/src/services/content/goals';
import { selectAdapters, type AdapterDeps, type ContentEnv } from '@/src/services/content/adapters/select';
import type { SourceAdapter } from '@/src/services/content/types';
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
  /** Used only if the engine itself throws, so the feed still never ends. */
  fallbackContent?: ContentService;
  fallbackPlaces?: PlacesService;
};

export function createEngineServices(opts: EngineServiceOptions = {}): { engine: FeedEngine; content: FeedContentService; places: PlacesService } {
  const now = opts.now ?? Date.now;
  const adapters = opts.adapters ?? selectAdapters(opts.env ?? {}, opts.deps);
  const engine = createFeedEngine({ adapters, seed: opts.seed, now });

  const content: FeedContentService = {
    async feedPage({ goalIds, cursor, limit, local, city, locale }) {
      try {
        const page = await engine.page({ goals: goalIds, cursor, limit, local, city, locale });
        return { items: page.items.map(toFeedItem), nextCursor: page.nextCursor };
      } catch (error) {
        if (!opts.fallbackContent) throw error;
        // Should not happen. If it does, the first demo sequence keeps the feed going, with ids of its own.
        const start = decodeCursor(cursor)?.pos ?? 0;
        const page = await opts.fallbackContent.feedPage({ goalIds: goalIds.map((g) => artGoal(resolveGoal(g))), cursor: start, limit, local });
        const items = (page.items as Awaited<ReturnType<FeedContentService['feedPage']>>['items']).map((item) => ({ ...item, id: `fb-${item.id}` }));
        return { items, nextCursor: encodeCursor('fallback', start + items.length) };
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
