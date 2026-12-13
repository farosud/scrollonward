import { TAXONOMY } from '@/src/data/taxonomy';
import { placeFacts, placeNearLabel } from '@/src/domain';

import { createEventsAdapter, nextOccurrence } from '../adapters/events';
import { PLACES_SEARCH_URL, createMockPlaces } from '../adapters/places';
import { selectAdapters } from '../adapters/select';
import { createTipsAdapter } from '../adapters/tips';
import { YOUTUBE_SEARCH_URL, createMockYouTube } from '../adapters/youtube';
import { resolveCity } from '../city';
import { resolveGoal } from '../goals';
import { guardItem, positiveTone } from '../tone';
import type { ContentItem, SourceAdapter, SourceRequest } from '../types';

// Wednesday 2 Dec 2026, 15:00 in Mendoza (UTC-3).
const NOW = Date.UTC(2026, 11, 2, 18, 0);
const DEMO = ['tango', 'paris', 'french', 'run', 'calm', 'hike', 'pottery', 'cook', 'read', 'bando'];
const req = (goal: string, over: Partial<SourceRequest> = {}): SourceRequest => ({ goal: resolveGoal(goal), locale: 'en', city: resolveCity('Mendoza'), now: NOW, ...over });
const res = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as unknown as Response;

async function drain(a: SourceAdapter, r: SourceRequest, maxPages = 50): Promise<ContentItem[]> {
  const out: ContentItem[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const page = await a.fetch({ ...r, cursor });
    out.push(...page.items);
    if (page.exhausted) return out;
    cursor = page.cursor;
  }
  throw new Error('never exhausted');
}

describe('goals and cities', () => {
  it('resolves demo ids, taxonomy ids and chip text', () => {
    expect(resolveGoal('tango')).toMatchObject({ id: 'dance-tango', name: 'Dance tango', catalog: 'tango', short: 'Tango' });
    expect(resolveGoal('dance-tango')).toMatchObject({ id: 'dance-tango', catalog: 'tango' });
    expect(resolveGoal('dance tango')).toMatchObject({ id: 'dance-tango', catalog: 'tango' });
    expect(resolveGoal('dance-salsa')).toMatchObject({ name: 'Dance salsa', short: 'Salsa', area: 'dance', local: true });
    expect(resolveGoal('dance-salsa').catalog).toBeUndefined();
    expect(resolveGoal('zzz qqq')).toMatchObject({ id: 'zzz-qqq', name: 'Zzz qqq', local: false });
  });
  it('maps typed cities to the launch cities', () => {
    expect(resolveCity('').id).toBe('mendoza');
    expect(resolveCity('Godoy Cruz, Mendoza').id).toBe('mendoza');
    expect(resolveCity('CABA').id).toBe('buenos-aires');
    expect(resolveCity('Palermo, Buenos Aires').id).toBe('buenos-aires');
    expect(resolveCity(' Madrid ')).toEqual({ id: 'other', label: 'Madrid' });
  });
});

describe('mock sources', () => {
  it('are rich for the 10 demo goals', async () => {
    for (const g of DEMO) {
      const lessons = await drain(createMockYouTube(), req(g));
      const text = await drain(createTipsAdapter(), req(g));
      const places = await drain(createMockPlaces(), req(g));
      const events = await drain(createEventsAdapter(), req(g));
      expect(lessons.length).toBeGreaterThanOrEqual(12);
      expect(text.filter((i) => i.type === 'tidbit').length).toBeGreaterThanOrEqual(6);
      expect(text.filter((i) => i.type === 'tip').length).toBeGreaterThanOrEqual(6);
      expect(places.length).toBeGreaterThanOrEqual(5);
      expect(events.length).toBeGreaterThanOrEqual(6);
      for (const list of [lessons, text, places, events]) expect(new Set(list.map((i) => i.key)).size).toBe(list.length);
      for (const tip of text.filter((i) => i.type === 'tip')) {
        expect(tip.tips).toHaveLength(3);
        expect(new Set(tip.tips?.map((t) => t.title)).size).toBe(3);
      }
    }
  });

  it('name the goal for every taxonomy goal, in a positive tone', async () => {
    expect(TAXONOMY.length).toBeGreaterThan(300);
    for (const goal of TAXONOMY) {
      const r = req(goal.id);
      const lessons = await drain(createMockYouTube(), r);
      const text = await drain(createTipsAdapter(), r);
      expect(lessons.length).toBeGreaterThanOrEqual(8);
      expect(text.length).toBeGreaterThanOrEqual(10);
      if (!r.goal.catalog) {
        expect(lessons.some((l) => l.title.includes(goal.name))).toBe(true);
        expect(text.some((t) => t.body.includes(goal.name) || t.tips?.some((x) => x.detail.includes(goal.name)))).toBe(true);
      }
      // The guard never drops a catalog card, whatever the goal is called.
      for (const item of [...lessons, ...text]) expect(guardItem(item)).not.toBeNull();
      const places = await drain(createMockPlaces(), r);
      expect(places.length).toBe(r.goal.local ? 5 : 0);
    }
  });

  it('gives places in the typed city, and none for goals with no local side', async () => {
    const madrid = await drain(createMockPlaces(), req('dance-salsa', { city: resolveCity('Madrid') }));
    expect(madrid).toHaveLength(5);
    expect(madrid.every((p) => p.place?.where === 'Madrid')).toBe(true);
    expect(await drain(createMockPlaces(), req('zzz qqq'))).toHaveLength(0);
    const ba = await drain(createMockPlaces(), req('tango', { city: resolveCity('Buenos Aires') }));
    expect(ba.every((p) => p.place?.where.includes('Buenos Aires'))).toBe(true);
  });
});

describe('curated events', () => {
  it('finds the next weekly slot in city time', () => {
    // Friday 21:30 after Wed 2 Dec 2026 is Fri 4 Dec, 21:30 (00:30 UTC on the 5th).
    expect(new Date(nextOccurrence(NOW, 5, '21:30')).toISOString()).toBe('2026-12-05T00:30:00.000Z');
    // Wednesday 19:00 is still ahead today; Wednesday 10:00 has passed, so next week.
    expect(new Date(nextOccurrence(NOW, 3, '19:00')).toISOString()).toBe('2026-12-02T22:00:00.000Z');
    expect(new Date(nextOccurrence(NOW, 3, '10:00')).toISOString()).toBe('2026-12-09T13:00:00.000Z');
  });
  it('filters by goal and city, soonest first, with upcoming dates', async () => {
    const a = createEventsAdapter();
    const first = await a.fetch(req('tango'));
    expect(first.items.length).toBeGreaterThanOrEqual(3);
    const starts = first.items.map((i) => i.event?.startsAt as number);
    expect(starts.every((t) => t >= NOW && t < NOW + 7 * 86_400_000)).toBe(true);
    expect([...starts].sort((x, y) => x - y)).toEqual(starts);
    expect(first.items.map((i) => i.title)).toContain('Milonga del Viernes');
    expect(first.items.find((i) => i.title === 'Milonga del Viernes')?.event).toMatchObject({ day: 'FRI', time: '21:30', when: 'Friday 21:30', remind: 'Friday at 19:00' });
    const ba = await a.fetch(req('tango', { city: resolveCity('Buenos Aires') }));
    expect(ba.items.length).toBeGreaterThanOrEqual(3);
    expect(ba.items.some((i) => i.title === 'Milonga del Viernes')).toBe(false);
    const later = await a.fetch(req('tango', { cursor: first.cursor }));
    expect(later.items[0].kicker).toBe('Coming up near you');
    expect(later.items[0].event?.when).toMatch(/^\w{3} \d+ Dec, /);
    expect(await a.fetch(req('tango', { city: resolveCity('Madrid') }))).toEqual({ items: [], exhausted: true });
    // An area level listing reaches goals without their own events.
    expect((await a.fetch(req('dance-salsa'))).items.length).toBeGreaterThan(0);
  });
  it('is repeatable for the same now', async () => {
    const a = createEventsAdapter();
    expect(await a.fetch(req('run'))).toEqual(await a.fetch(req('run')));
  });
});

describe('tone guard', () => {
  it('rewrites soft negatives and turns shouting down', () => {
    expect(positiveTone('5 common mistakes to avoid in tango').text).toBe('5 easy fixes in tango');
    expect(positiveTone("You're doing it wrong").text).toBe('Here is a smoother way to do it');
    expect(positiveTone('THE BEST TANGO WALK TUTORIAL!!!').text).toBe('The best tango walk tutorial.');
    expect(positiveTone('Tango basics: the walk')).toEqual({ text: 'Tango basics: the walk', changed: false, blocked: false });
  });
  it('blocks shaming, doom and diet culture', () => {
    for (const t of ['Why you suck at running', 'Burn belly fat fast', 'No excuses workout', 'Odio correr', 'This will destroy your knees']) {
      expect(positiveTone(t).blocked).toBe(true);
    }
  });
});

describe('selectAdapters', () => {
  const VIDEO = { items: [{ id: { videoId: 'abc123' }, snippet: { title: 'Tango walk &amp; embrace', channelTitle: 'Real Channel', thumbnails: { high: { url: 'https://i.ytimg.com/vi/abc123/hq.jpg' } } } }], nextPageToken: 'P2' };
  const PLACE = { places: [{ id: 'pl1', displayName: { text: 'Real Studio' }, shortFormattedAddress: 'Av. San Martín 100', googleMapsUri: 'https://maps.google.com/?cid=1' }] };

  it('uses mocks and no network without keys', async () => {
    const fetchMock = jest.fn();
    for (const env of [{}, { EXPO_PUBLIC_YOUTUBE_API_KEY: '', EXPO_PUBLIC_GOOGLE_PLACES_API_KEY: '  ' }]) {
      const adapters = selectAdapters(env, { fetch: fetchMock as unknown as typeof fetch });
      expect(adapters.map((a) => [a.id, a.kind, a.mode])).toEqual([['youtube', 'lessons', 'mock'], ['places', 'places', 'mock'], ['events', 'events', 'curated'], ['tips', 'text', 'generated']]);
      for (const a of adapters) expect((await a.fetch(req('tango'))).items.length).toBeGreaterThan(0);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('goes live per key and maps the API results', async () => {
    const fetchMock = jest.fn(async (url: string) => res(url.startsWith(YOUTUBE_SEARCH_URL) ? VIDEO : PLACE));
    const adapters = selectAdapters({ EXPO_PUBLIC_YOUTUBE_API_KEY: 'yt-key', EXPO_PUBLIC_GOOGLE_PLACES_API_KEY: 'pl-key' }, { fetch: fetchMock as unknown as typeof fetch });
    expect(adapters.map((a) => a.mode)).toEqual(['live', 'live', 'curated', 'generated']);

    const lessons = await adapters[0].fetch(req('tango'));
    expect(lessons.items[0]).toMatchObject({ key: 'yt:abc123', title: 'Tango walk & embrace', creator: 'Real Channel', url: 'https://www.youtube.com/watch?v=abc123', imageUrl: 'https://i.ytimg.com/vi/abc123/hq.jpg' });
    expect(lessons.exhausted).toBe(false);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('key=yt-key');
    expect(url).toContain('q=Dance+tango+beginner+lesson');
    await adapters[0].fetch(req('tango', { cursor: lessons.cursor }));
    expect(String(fetchMock.mock.calls[1][0])).toContain('pageToken=P2');

    const places = await adapters[1].fetch(req('tango'));
    expect(places.items[0]).toMatchObject({ key: 'place:pl1', title: 'Real Studio', meta: 'Nearby · Google Maps', url: 'https://maps.google.com/?cid=1' });
    const call = fetchMock.mock.calls.find((c) => String(c[0]) === PLACES_SEARCH_URL) as unknown as [string, RequestInit];
    expect((call[1].headers as Record<string, string>)['X-Goog-Api-Key']).toBe('pl-key');
    expect(JSON.parse(String(call[1].body)).textQuery).toBe('tango classes in Mendoza');

    expect((call[1].headers as Record<string, string>)['X-Goog-FieldMask']).toEqual(expect.stringMatching(/places\.rating.*places\.userRatingCount|places\.userRatingCount.*places\.rating/));
    expect((call[1].headers as Record<string, string>)['X-Goog-FieldMask']).toContain('places.location');

    // One key only: the other source stays a mock.
    expect(selectAdapters({ EXPO_PUBLIC_YOUTUBE_API_KEY: 'k' }).map((a) => a.mode)).toEqual(['live', 'mock', 'curated', 'generated']);
  });

  it('gives live places their real rating and distance, and nothing in place of a missing one', async () => {
    const api = {
      places: [
        // About 2 km south of Plaza Independencia.
        { id: 'a', displayName: { text: 'Rated Studio' }, shortFormattedAddress: 'Av. San Martín 100', rating: 4.6, userRatingCount: 128, location: { latitude: -32.9075, longitude: -68.8458 } },
        { id: 'b', displayName: { text: 'New Salon' }, shortFormattedAddress: 'Calle Sarmiento 20' },
        // Values the API should never send are not shown either.
        { id: 'c', displayName: { text: 'Odd Club' }, rating: 0, userRatingCount: 0, location: { latitude: 'x' } },
        { id: 'd', displayName: { text: 'Unreviewed Hall' }, rating: 5, location: { latitude: -32.8895, longitude: -68.8458 } },
      ],
    };
    const fetchMock = jest.fn(async () => res(api));
    const [, places] = selectAdapters({ EXPO_PUBLIC_GOOGLE_PLACES_API_KEY: 'pl-key' }, { fetch: fetchMock as unknown as typeof fetch });

    const [rated, bare, odd, unreviewed] = (await places.fetch(req('tango'))).items.map((i) => i.place!);
    expect(rated).toMatchObject({ name: 'Rated Studio', rating: 4.6, ratingCount: 128, kmFrom: 'center', provider: 'google' });
    expect(rated.km).toBeCloseTo(2, 1);
    expect(placeFacts(rated)).toEqual({ distance: '2 km from the center', distanceLong: '2 km from the center', rating: '4.6 (128)', ratingLong: '4.6 rating on Google Maps, 128 reviews' });
    expect(placeNearLabel(rated)).toBe('Near you · 2 km from the center');

    for (const place of [bare, odd]) {
      expect(place).not.toHaveProperty('km');
      expect(place).not.toHaveProperty('rating');
      expect(place).not.toHaveProperty('ratingCount');
      expect(placeFacts(place)).toEqual({});
      expect(placeNearLabel(place)).toBe('Near you');
    }
    // A rating with no count, at the very middle of the city.
    expect(placeFacts(unreviewed)).toMatchObject({ rating: '5.0', ratingLong: '5.0 rating on Google Maps', distance: '0.1 km from the center' });

    // No made up numbers in the card's own words.
    const items = (await places.fetch(req('tango'))).items;
    expect(JSON.stringify(items)).not.toMatch(/\b0 km|undefined|NaN|demo/);
    expect(items[1].takeaways).toEqual(['Tango nearby, see opening hours', 'Calle Sarmiento 20', 'Listed on Google Maps']);

    // A city typed in freely has no center to measure from: the rating shows, the distance does not.
    const [abroad] = (await places.fetch(req('tango', { city: resolveCity('Reykjavik') }))).items.map((i) => i.place!);
    expect(abroad.rating).toBe(4.6);
    expect(placeFacts(abroad).distance).toBeUndefined();
  });

  it('keeps the demo distance and rating on mock places', async () => {
    const [first] = await drain(createMockPlaces(), req('tango'));
    expect(first.place).toMatchObject({ name: 'Studio Compás', km: 2.1, rating: 4.8 });
    expect(first.place).not.toHaveProperty('provider');
    expect(first.meta).toBe('Nearby · 2.1 km · 4.8 rating (demo data)');
    expect(first.takeaways[1]).toBe('2.1 km away in Godoy Cruz, Mendoza');
    expect(placeFacts(first.place)).toEqual({ distance: '2.1 km', distanceLong: '2.1 km away', rating: '4.8 (demo)', ratingLong: '4.8 rating (demo data)' });
    expect(placeNearLabel(first.place)).toBe('Near you · 2.1 km');
    for (const goal of DEMO) {
      for (const item of await drain(createMockPlaces(), req(goal))) {
        expect(placeFacts(item.place)).toMatchObject({ distance: expect.stringMatching(/^\d+(\.\d)? km$/), rating: expect.stringMatching(/^\d(\.\d)? \(demo\)$/) });
      }
    }
  });

  it('falls back to the mock on errors, bad status, timeouts and empty results', async () => {
    const mockFirst = (await createMockYouTube().fetch(req('tango'))).items[0].key;
    const failures: Record<string, () => Promise<Response>> = {
      network: async () => { throw new TypeError('Failed to fetch'); },
      status: async () => res({}, false),
      timeout: () => new Promise<Response>(() => undefined),
      empty: async () => res({ items: [] }),
      garbage: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json'); } }) as unknown as Response,
    };
    for (const [name, impl] of Object.entries(failures)) {
      const fetchMock = jest.fn(impl);
      const [youtube, places] = selectAdapters({ EXPO_PUBLIC_YOUTUBE_API_KEY: 'k', EXPO_PUBLIC_GOOGLE_PLACES_API_KEY: 'k' }, { fetch: fetchMock as unknown as typeof fetch, timeoutMs: 20 });
      const page = await youtube.fetch(req('tango'));
      expect([name, page.items[0]?.key]).toEqual([name, mockFirst]);
      expect((await places.fetch(req('tango'))).items[0].key).toMatch(/^place-demo:/);
      // The stream stays on the mock: the next page does not call the API again.
      const calls = fetchMock.mock.calls.length;
      const next = await youtube.fetch(req('tango', { cursor: page.cursor }));
      expect(next.items.length).toBeGreaterThan(0);
      expect(next.items[0].key).not.toBe(mockFirst);
      expect(fetchMock.mock.calls.length).toBe(calls);
    }
  });

  it('falls back mid stream when a later live page fails', async () => {
    let n = 0;
    const fetchMock = jest.fn(async () => { if (n++ > 0) throw new Error('quota'); return res(VIDEO); });
    const [youtube] = selectAdapters({ EXPO_PUBLIC_YOUTUBE_API_KEY: 'k' }, { fetch: fetchMock as unknown as typeof fetch });
    const first = await youtube.fetch(req('tango'));
    const second = await youtube.fetch(req('tango', { cursor: first.cursor }));
    expect(first.items[0].key).toBe('yt:abc123');
    expect(second.items[0].key).toBe('yt-demo:dance-tango:0');
  });
});
