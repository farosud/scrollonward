/**
 * Nearby schools and studios.
 *
 * `createGooglePlacesAdapter` calls Places API (New) Text Search (only built
 * when a key is set). `createMockPlaces` serves deterministic demo places.
 *
 * TODO(location-search): Emi mentioned "Treg" for searching places. Not implemented.
 * The location search provider is to be confirmed; today it is Google Places
 * (Places API (New) Text Search). See docs/ai-provider-setup.md.
 */
import type { Place } from '@/src/domain';

import { placesFor } from '../catalog/places';
import { cityCenter, kmBetween } from '../city';
import type { ContentItem, GoalInfo, SourceAdapter } from '../types';
import { fetchJson, type FetchLike } from './http';

function toItem(goal: GoalInfo, place: Place, key: string, url?: string): ContentItem {
  // A live listing says only what the API said: no distance or rating is made up for it.
  const live = !!place.provider;
  return {
    key,
    source: 'places',
    type: 'school',
    goal: goal.ref,
    title: place.name,
    body: `${place.what}, ${place.when}. ${place.where}. ${place.perk}.`,
    meta: live ? 'Nearby · Google Maps' : `Nearby · ${place.km} km · ${place.rating} rating (demo data)`,
    kicker: 'Near you',
    planTitle: place.planTitle,
    takeaways: [`${place.what}, ${place.when}`, live ? place.where : `${place.km} km away in ${place.where}`, place.perk],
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
      const items = all.slice(start, end).map((p) => toItem(goal, p, `place-demo:${city.id}:${p.name}`));
      return { items, cursor: String(end), exhausted: end >= all.length };
    },
  };
}

export type GooglePlacesOptions = { apiKey: string; fetch?: FetchLike; timeoutMs?: number; maxPages?: number };

type TextSearchResponse = {
  nextPageToken?: string;
  places?: {
    id?: string;
    displayName?: { text?: string };
    shortFormattedAddress?: string;
    formattedAddress?: string;
    googleMapsUri?: string;
    location?: { latitude?: number; longitude?: number };
    rating?: number;
    userRatingCount?: number;
  }[];
};

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const PLACES_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
/**
 * `location` is a Pro field. `rating` and `userRatingCount` are the real rating the cards
 * show, and they bill the call at the Enterprise price: drop the two to go back to Pro
 * (the cards then hide the rating). Phone, website and hours are not asked for.
 */
const FIELD_MASK =
  'places.id,places.displayName,places.shortFormattedAddress,places.formattedAddress,places.googleMapsUri,places.location,places.rating,places.userRatingCount,nextPageToken';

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
      const center = cityCenter(city);
      for (const p of data.places ?? []) {
        const name = p.displayName?.text?.trim();
        if (!p.id || !name) continue;
        const where = p.shortFormattedAddress ?? p.formattedAddress ?? city.label;
        const place: Place = { name, what: `${goal.short} nearby`, when: 'see opening hours', where, perk: 'Listed on Google Maps', planTitle: `Visit ${name}`, provider: 'google' };
        // Real values or nothing: a place with no rating yet, or in a city we have no center for, shows neither.
        if (num(p.rating) && p.rating >= 1 && p.rating <= 5) {
          place.rating = p.rating;
          if (num(p.userRatingCount) && p.userRatingCount > 0) place.ratingCount = p.userRatingCount;
        }
        // The app stores a city, not coordinates: the distance is from the middle of that city.
        const lat = p.location?.latitude;
        const lng = p.location?.longitude;
        if (center && num(lat) && num(lng)) {
          place.km = Math.max(0.1, Math.round(kmBetween(center, { lat, lng }) * 10) / 10);
          place.kmFrom = 'center';
        }
        items.push(toItem(goal, place, `place:${p.id}`, p.googleMapsUri));
      }
      const next = data.nextPageToken;
      const done = !next || page + 1 >= maxPages;
      return { items, cursor: done ? undefined : `${page + 1}|${next}`, exhausted: done };
    },
  };
}
