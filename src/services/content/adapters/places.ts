/**
 * Nearby schools and studios.
 *
 * `createGooglePlacesAdapter` calls Places API (New) Text Search (only built
 * when a key is set). `createMockPlaces` serves deterministic demo places.
 */
import type { Place } from '@/src/domain';

import { placesFor } from '../catalog/places';
import type { ContentItem, GoalInfo, SourceAdapter } from '../types';
import { fetchJson, type FetchLike } from './http';

function toItem(goal: GoalInfo, place: Place, key: string, demo: boolean, url?: string): ContentItem {
  return {
    key,
    source: 'places',
    type: 'school',
    goal: goal.ref,
    title: place.name,
    body: `${place.what}, ${place.when}. ${place.where}. ${place.perk}.`,
    meta: demo ? `Nearby · ${place.km} km · ${place.rating} rating (demo data)` : 'Nearby · Google Maps',
    kicker: 'Near you',
    planTitle: place.planTitle,
    takeaways: [`${place.what}, ${place.when}`, `${place.km} km away in ${place.where}`, place.perk],
    place,
    ...(url ? { url } : null),
  };
}

export function createMockPlaces(): SourceAdapter {
  return {
    id: 'places',
    kind: 'places',
    mode: 'mock',
    types: ['school'],
    async fetch({ goal, city, cursor, limit = 3 }) {
      const all = placesFor(goal, city);
      const start = Number(cursor) || 0;
      const end = Math.min(all.length, start + limit);
      const items = all.slice(start, end).map((p) => toItem(goal, p, `place-demo:${city.id}:${p.name}`, true));
      return { items, cursor: String(end), exhausted: end >= all.length };
    },
  };
}

export type GooglePlacesOptions = { apiKey: string; fetch?: FetchLike; timeoutMs?: number; maxPages?: number };

type TextSearchResponse = {
  nextPageToken?: string;
  places?: { id?: string; displayName?: { text?: string }; shortFormattedAddress?: string; formattedAddress?: string; googleMapsUri?: string }[];
};

export const PLACES_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
/** Pro fields only. Adding rating, phone, website or hours moves the call to the Enterprise price. */
const FIELD_MASK = 'places.id,places.displayName,places.shortFormattedAddress,places.formattedAddress,places.googleMapsUri,nextPageToken';

export function createGooglePlacesAdapter(opts: GooglePlacesOptions): SourceAdapter {
  const { apiKey, timeoutMs = 6000, maxPages = 2 } = opts;
  return {
    id: 'places',
    kind: 'places',
    mode: 'live',
    types: ['school'],
    async fetch({ goal, city, cursor, limit = 10, locale }) {
      if (!goal.local) return { items: [], exhausted: true };
      const [pageStr, token] = (cursor ?? '0|').split('|');
      const page = Number(pageStr) || 0;
      const what = locale === 'es' ? `clases de ${goal.short.toLowerCase()}` : `${goal.short.toLowerCase()} classes`;
      const body: Record<string, unknown> = { textQuery: `${what} in ${city.label}`, pageSize: Math.min(20, Math.max(1, limit)), languageCode: locale };
      if (token) body.pageToken = token;
      const data = (await fetchJson(
        opts.fetch ?? fetch,
        PLACES_SEARCH_URL,
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': FIELD_MASK }, body: JSON.stringify(body) },
        timeoutMs,
      )) as TextSearchResponse;
      const items: ContentItem[] = [];
      for (const p of data.places ?? []) {
        const name = p.displayName?.text?.trim();
        if (!p.id || !name) continue;
        const where = p.shortFormattedAddress ?? p.formattedAddress ?? city.label;
        // The app stores a city, not coordinates, and the Pro field mask has no rating:
        // distance and rating stay at 0 until the card UI can hide them.
        const place: Place = { name, what: `${goal.short} nearby`, when: 'see opening hours', where, km: 0, rating: 0, perk: 'Listed on Google Maps', planTitle: `Visit ${name}` };
        items.push(toItem(goal, place, `place:${p.id}`, false, p.googleMapsUri));
      }
      const next = data.nextPageToken;
      const done = !next || page + 1 >= maxPages;
      return { items, cursor: done ? undefined : `${page + 1}|${next}`, exhausted: done };
    },
  };
}
