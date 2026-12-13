import React, { act, useEffect } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { EXPLORE_TYPES } from '@/src/data/feed';
import { resetServices, setServices } from '@/src/services/registry';
import type { FeedContentService, FeedRequest } from '@/src/services/types';

import { createEngineServices } from '../service';
import { browseKey, useExploreFeed, type ExploreFeed, type ExploreFeedInput } from '../useExploreFeed';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Wednesday 2 Dec 2026, 15:00 in Mendoza (UTC-3).
const NOW = Date.UTC(2026, 11, 2, 18, 0);
const BASE: ExploreFeedInput = { goals: ['tango', 'paris', 'run'], only: EXPLORE_TYPES, local: true, city: 'Mendoza', locale: 'en', pageSize: 24 };

/** Stands in for the Explore screen: holds the list the screen would draw. */
let feed: ExploreFeed;
function Screen(props: ExploreFeedInput) {
  const list = useExploreFeed(props);
  useEffect(() => {
    feed = list;
  });
  return <></>;
}

let root: Root;
const show = (over: Partial<ExploreFeedInput> = {}) => act(async () => root.render(<Screen {...BASE} {...over} />));
const turn = () => act(async () => new Promise<void>((r) => setImmediate(r)));

/** Waits for the page that is on its way. */
async function settled() {
  for (let i = 0; i < 300 && feed.status === 'loading'; i++) await turn();
  expect(feed.status).not.toBe('loading');
}
async function more() {
  await act(async () => feed.loadMore());
  await settled();
}
async function toTheEnd() {
  for (let i = 0; i < 40 && !feed.ended; i++) await more();
  expect(feed.ended).toBe(true);
}

/** The registry's content service as the app wires it (engine and mock sources), with a fixed seed and clock. */
function serve(wrap: (real: FeedContentService) => FeedContentService = (real) => real): FeedRequest[] {
  const asked: FeedRequest[] = [];
  const real = createEngineServices({ seed: 5, now: () => NOW }).content;
  const inner = wrap(real);
  setServices({
    content: {
      feedPage(req) {
        asked.push(req);
        return inner.feedPage(req);
      },
    },
  });
  return asked;
}

beforeEach(() => {
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
  resetServices();
});

describe('Explore list', () => {
  it('shows browsable cards for the goals it is given, and none of the feed-only kinds', async () => {
    serve();
    await show();
    await settled();
    expect(feed.status).toBe('ready');
    expect(feed.ended).toBe(false);
    expect(feed.items.length).toBeGreaterThanOrEqual(12);
    expect(new Set(feed.items.map((c) => c.goalRef))).toEqual(new Set(['tango', 'paris', 'run']));
    for (const card of feed.items) {
      expect(EXPLORE_TYPES).toContain(card.type);
      expect(card.revisit).toBeUndefined();
      expect(card.img).toBeTruthy();
    }
    // Enough kinds for the "Featured" row: something nearby, a lesson, a place.
    for (const kind of ['lesson', 'school', 'event']) expect(feed.items.some((c) => c.type === kind)).toBe(true);
  });

  it('gives each tab its own kind, starting the list over', async () => {
    serve();
    await show();
    await settled();
    let epoch = feed.epoch;
    for (const kind of ['lesson', 'tidbit', 'tip', 'school', 'event', 'creator'] as const) {
      await show({ only: [kind] });
      expect(feed.epoch).toBeGreaterThan(epoch);
      epoch = feed.epoch;
      // The cards of the tab before are gone at once, not after the new page lands.
      expect(feed.items.every((c) => c.type === kind)).toBe(true);
      await settled();
      expect(feed.items.length).toBeGreaterThan(0);
      expect(feed.items.every((c) => c.type === kind)).toBe(true);
      if (kind === 'school') expect(feed.items.every((c) => !!c.place?.name)).toBe(true);
      if (kind === 'event') expect(feed.items.every((c) => !!c.event?.when)).toBe(true);
    }
  });

  it('pages as the user scrolls and stops when the sources run out: nothing repeats, nothing comes back', async () => {
    const asked = serve();
    await show();
    await settled();
    const sizes = [feed.items.length];
    for (let i = 0; i < 40 && !feed.ended; i++) {
      await more();
      sizes.push(feed.items.length);
    }
    expect(feed.ended).toBe(true);
    expect(sizes.length).toBeGreaterThan(3);
    // Every load but the last brought cards.
    for (let i = 1; i < sizes.length - 1; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1]);
    expect(feed.items.length).toBeGreaterThan(60);

    expect(new Set(feed.items.map((c) => c.id)).size).toBe(feed.items.length);
    expect(new Set(feed.items.map(browseKey)).size).toBe(feed.items.length);
    expect(feed.items.some((c) => c.revisit)).toBe(false);
    expect(feed.items.map((c) => c.index)).toEqual(feed.items.map((_, i) => i));

    // Each page was asked for with the cursor of the one before, and the end is the end.
    expect(asked.slice(1).every((r) => typeof r.cursor === 'string')).toBe(true);
    expect(new Set(asked.map((r) => r.cursor)).size).toBe(asked.length);
    const calls = asked.length;
    await more();
    expect(asked.length).toBe(calls);
  });

  it('a short tab ends in one load, with every card it has', async () => {
    serve();
    await show({ only: ['event'] });
    await settled();
    expect(feed.ended).toBe(true);
    expect(feed.items.length).toBeGreaterThan(3);
    expect(new Set(feed.items.map((c) => c.title)).size).toBe(feed.items.length);
  });

  it('is empty and finished, not stuck loading, when a tab has nothing for the goals', async () => {
    serve();
    // A goal with no local side has no places.
    await show({ goals: ['zzz qqq'], only: ['school'] });
    await settled();
    expect(feed).toMatchObject({ items: [], status: 'ready', ended: true });
  });

  it('leaves places and events out when local cards are off', async () => {
    serve();
    await show({ local: false });
    await settled();
    await toTheEnd();
    expect(feed.items.length).toBeGreaterThan(40);
    expect(feed.items.some((c) => c.type === 'school' || c.type === 'event')).toBe(false);
  });

  it('follows the goals: one added keeps the list and joins it, one removed starts it over', async () => {
    const asked = serve();
    await show({ goals: ['tango'] });
    await settled();
    const first = feed.items.map((c) => c.id);
    const epoch = feed.epoch;
    expect(feed.items.every((c) => c.goalRef === 'tango')).toBe(true);

    await show({ goals: ['tango', 'calm'] });
    expect(feed.epoch).toBe(epoch);
    expect(feed.items.map((c) => c.id)).toEqual(first);
    await more();
    expect(asked[asked.length - 1].goalIds).toEqual(['tango', 'calm']);
    expect(feed.items.slice(0, first.length).map((c) => c.id)).toEqual(first);
    expect(feed.items.some((c) => c.goalRef === 'calm')).toBe(true);

    await show({ goals: ['calm'] });
    expect(feed.epoch).toBe(epoch + 1);
    await settled();
    expect(feed.items.length).toBeGreaterThan(0);
    expect(feed.items.every((c) => c.goalRef === 'calm')).toBe(true);
  });

  it('asks again for another city or language', async () => {
    const asked = serve();
    await show();
    await settled();
    await show({ city: 'Buenos Aires', locale: 'es' });
    await settled();
    expect(asked[asked.length - 1]).toMatchObject({ city: 'Buenos Aires', locale: 'es', goalIds: ['tango', 'paris', 'run'] });
    expect(asked[asked.length - 1].cursor).toBeUndefined();
    const places = feed.items.filter((c) => c.type === 'school');
    expect(places.length).toBeGreaterThan(0);
    expect(places.every((c) => c.place?.where.includes('Buenos Aires'))).toBe(true);
  });

  it('drops a late answer for a list that has since started over', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    serve((real) => ({
      async feedPage(req) {
        // Lessons are slow, everything else answers at once.
        if (req.only?.includes('lesson')) await held;
        return real.feedPage(req);
      },
    }));
    await show({ only: ['lesson'] });
    expect(feed.status).toBe('loading');
    await show({ only: ['event'] });
    await settled();
    const events = feed.items.map((c) => c.id);
    expect(events.length).toBeGreaterThan(0);
    await act(async () => release());
    for (let i = 0; i < 20; i++) await turn();
    expect(feed.items.map((c) => c.id)).toEqual(events);
    expect(feed.items.every((c) => c.type === 'event')).toBe(true);
  });

  it('says so when a page fails, keeps what it has, and picks up where it stopped on retry', async () => {
    let fail = true;
    serve((real) => ({
      async feedPage(req) {
        if (fail) throw new Error('offline');
        return real.feedPage(req);
      },
    }));
    await show();
    await settled();
    expect(feed).toMatchObject({ items: [], status: 'error', ended: false });

    fail = false;
    await more();
    expect(feed.status).toBe('ready');
    const loaded = feed.items.map((c) => c.id);
    expect(loaded.length).toBeGreaterThan(0);

    fail = true;
    await more();
    expect(feed.status).toBe('error');
    expect(feed.items.map((c) => c.id)).toEqual(loaded);

    fail = false;
    await more();
    expect(feed.status).toBe('ready');
    expect(feed.items.length).toBeGreaterThan(loaded.length);
    expect(new Set(feed.items.map((c) => c.id)).size).toBe(feed.items.length);
  });
});

describe('content service, browsing', () => {
  it('serves only the kinds asked for, with the same ids the feed gives the same content', async () => {
    const { content } = createEngineServices({ seed: 5, now: () => NOW });
    const lessons = new Set<string>();
    let cursor: string | undefined;
    for (let p = 0; p < 4; p++) {
      const page = await content.feedPage({ goalIds: ['tango'], only: ['lesson'], limit: 24, cursor });
      expect(page.items.every((c) => c.type === 'lesson')).toBe(true);
      page.items.filter((c) => !c.revisit).forEach((c) => lessons.add(c.id));
      cursor = page.nextCursor;
    }
    // A card saved or planned in the feed is the same card in Explore.
    const inFeed = (await content.feedPage({ goalIds: ['tango'], limit: 24 })).items.filter((c) => c.type === 'lesson' && !c.revisit);
    expect(inFeed.length).toBeGreaterThan(0);
    for (const card of inFeed) expect(lessons.has(card.id)).toBe(true);
  });

  it('marks cards that come back, so Explore can leave them out', async () => {
    const { content } = createEngineServices({ seed: 5, now: () => NOW });
    const page = await content.feedPage({ goalIds: ['tango'], only: ['event'], limit: 24 });
    const again = page.items.filter((c) => c.revisit);
    expect(again.length).toBeGreaterThan(0);
    expect(page.items.some((c) => !c.revisit)).toBe(true);
    for (const card of again) expect(card.id).toMatch(/~r\d+/);
  });

  it('does not let browsing push the feed out of memory', async () => {
    const { content } = createEngineServices({ seed: 5, now: () => NOW });
    const goals = ['tango', 'paris', 'run'];
    const first = await content.feedPage({ goalIds: goals });
    // A long Explore visit: every tab, for every goal.
    for (const goal of goals) for (const kind of EXPLORE_TYPES) await content.feedPage({ goalIds: [goal], only: [kind] });
    const second = await content.feedPage({ goalIds: goals, cursor: first.nextCursor });
    expect(second.items[0].index).toBe(first.items.length);
    const ids = [...first.items, ...second.items].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    // The feed carried on in its own session: no card was dealt again under a new id.
    expect(ids.some((id) => /~x/.test(id))).toBe(false);
  });
});
