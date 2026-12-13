/**
 * Lessons from YouTube.
 *
 * `createYouTubeAdapter` calls the YouTube Data API v3 search (only built
 * when a key is set). `createMockYouTube` serves the in-repo lesson catalog.
 */
import { AREA_LESSONS, GENERIC_LESSONS, LESSON_CATALOG, type LessonRow } from '../catalog/lessons';
import { fill, tipsFor } from '../catalog/text';
import type { ContentItem, GoalInfo, SourceAdapter } from '../types';
import { decodeEntities, fetchJson, type FetchLike } from './http';

const BODIES = [
  'A short clip picked for where you are right now.',
  'Watch once, try it once. That is the whole lesson.',
  'Small, clear and free to watch. A good next step.',
];

function mockLessons(goal: GoalInfo): { lessons: LessonRow[]; creators: string[] } {
  if (goal.catalog) return LESSON_CATALOG[goal.catalog];
  const rows = [...GENERIC_LESSONS, ...AREA_LESSONS[goal.area]].map<LessonRow>(([t, m]) => [fill(t, goal).replace(/^./, (c) => c.toUpperCase()), m]);
  // Interleave goal named and area lessons so the first cards are not all templates.
  const own = rows.slice(0, GENERIC_LESSONS.length);
  const area = rows.slice(GENERIC_LESSONS.length);
  const mixed: LessonRow[] = [];
  for (let i = 0; i < own.length; i++) {
    mixed.push(own[i]);
    if (area[i]) mixed.push(area[i]);
  }
  return { lessons: mixed, creators: [`@${goal.id.replace(/-/g, '.').slice(0, 18)}.demo`, '@first.steps.demo'] };
}

export function createMockYouTube(): SourceAdapter {
  return {
    id: 'youtube',
    kind: 'lessons',
    mode: 'mock',
    types: ['lesson'],
    async fetch({ goal, cursor, limit = 6 }) {
      const { lessons, creators } = mockLessons(goal);
      const takeaways = tipsFor(goal).slice(0, 3).map((t) => t.title.replace(/\.$/, ''));
      const start = Number(cursor) || 0;
      const end = Math.min(lessons.length, start + limit);
      const items = lessons.slice(start, end).map<ContentItem>(([title, minutes], k) => {
        const n = start + k;
        // The main teacher gives most lessons, the others drop in.
        const creator = creators[n % 4 === 3 ? 1 % creators.length : n % 7 === 5 ? 2 % creators.length : 0];
        const course = `Lesson ${n + 1} of a free ${lessons.length} part course`;
        return {
          key: `yt-demo:${goal.id}:${n}`,
          source: 'youtube',
          type: 'lesson',
          goal: goal.ref,
          title,
          body: `${course}. ${BODIES[n % BODIES.length]}`,
          meta: `${creator} · YouTube · ${minutes} min`,
          kicker: `${goal.short} lesson`,
          planTitle: `Watch: ${title}`,
          takeaways,
          creator,
          minutes,
          course,
        };
      });
      return { items, cursor: String(end), exhausted: end >= lessons.length };
    },
  };
}

export type YouTubeOptions = {
  apiKey: string;
  fetch?: FetchLike;
  timeoutMs?: number;
  /** Search costs quota (100 calls a day by default): stop paging a goal after this many. */
  maxPages?: number;
};

type SearchResponse = {
  nextPageToken?: string;
  items?: { id?: { videoId?: string }; snippet?: { title?: string; description?: string; channelTitle?: string; thumbnails?: Record<string, { url?: string } | undefined> } }[];
};

export const YOUTUBE_SEARCH_URL = 'https://www.googleapis.com/youtube/v3/search';

export function createYouTubeAdapter(opts: YouTubeOptions): SourceAdapter {
  const { apiKey, timeoutMs = 6000, maxPages = 4 } = opts;
  return {
    id: 'youtube',
    kind: 'lessons',
    mode: 'live',
    types: ['lesson'],
    async fetch({ goal, cursor, limit = 10, locale }) {
      const [pageStr, token] = (cursor ?? '0|').split('|');
      const page = Number(pageStr) || 0;
      const q = locale === 'es' ? `${goal.nameEs} clase para principiantes` : `${goal.name} beginner lesson`;
      const params = new URLSearchParams({
        part: 'snippet',
        type: 'video',
        videoEmbeddable: 'true',
        safeSearch: 'strict',
        maxResults: String(Math.min(50, Math.max(1, limit))),
        relevanceLanguage: locale,
        q,
        key: apiKey,
      });
      if (token) params.set('pageToken', token);
      const data = (await fetchJson(opts.fetch ?? fetch, `${YOUTUBE_SEARCH_URL}?${params.toString()}`, { headers: { Accept: 'application/json' } }, timeoutMs)) as SearchResponse;
      const items: ContentItem[] = [];
      for (const v of data.items ?? []) {
        const id = v.id?.videoId;
        const title = decodeEntities(v.snippet?.title ?? '').trim();
        if (!id || !title) continue;
        const creator = decodeEntities(v.snippet?.channelTitle ?? 'YouTube');
        const thumbs = v.snippet?.thumbnails ?? {};
        const description = decodeEntities(v.snippet?.description ?? '').trim();
        items.push({
          key: `yt:${id}`,
          source: 'youtube',
          type: 'lesson',
          goal: goal.ref,
          title,
          body: description ? description.slice(0, 140) : BODIES[items.length % BODIES.length],
          meta: `${creator} · YouTube`,
          kicker: `${goal.short} lesson`,
          planTitle: `Watch: ${title}`,
          takeaways: [],
          creator,
          url: `https://www.youtube.com/watch?v=${id}`,
          imageUrl: (thumbs.high ?? thumbs.medium ?? thumbs.default)?.url,
        });
      }
      const next = data.nextPageToken;
      const done = !next || page + 1 >= maxPages;
      return { items, cursor: done ? undefined : `${page + 1}|${next}`, exhausted: done };
    },
  };
}
