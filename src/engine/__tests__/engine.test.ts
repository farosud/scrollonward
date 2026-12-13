import { selectAdapters } from '@/src/services/content/adapters/select';
import { resolveGoal } from '@/src/services/content/goals';
import { positiveTone } from '@/src/services/content/tone';
import type { ContentItem, SourceAdapter, SourceType } from '@/src/services/content/types';
import { resetServices, getServices, setServices } from '@/src/services/registry';

import { toFeedItem } from '../cards';
import { createFeedEngine, decodeCursor, type EngineCard, type EngineRequest, type FeedEngine } from '../engine';
import { createEngineServices } from '../service';

const NOW = Date.UTC(2026, 11, 2, 18, 0);
const engineWith = (seed: number | string = 7, adapters = selectAdapters({})) => createFeedEngine({ adapters, seed, now: () => NOW });

async function scroll(engine: FeedEngine, req: EngineRequest, pages: number, limit = 12) {
  const cards: EngineCard[] = [];
  const cursors: string[] = [];
  let cursor: string | undefined;
  for (let p = 0; p < pages; p++) {
    const page = await engine.page({ ...req, cursor, limit });
    expect(page.items).toHaveLength(limit);
    expect(typeof page.nextCursor).toBe('string');
    cards.push(...page.items);
    cursors.push(page.nextCursor);
    cursor = page.nextCursor;
  }
  return { cards, cursors };
}

const share = (cards: EngineCard[], pick: (c: EngineCard) => string) => {
  const out: Record<string, number> = {};
  for (const c of cards) out[pick(c)] = (out[pick(c)] ?? 0) + 1 / cards.length;
  return out;
};
const repeats = (cards: EngineCard[], pick: (c: EngineCard) => string) => cards.filter((c, i) => i > 0 && pick(c) === pick(cards[i - 1])).length;

/** A tiny source: `count` items per goal, two per page, then exhausted. */
function tiny(id: string, type: SourceType, count: number, log: string[] = []): SourceAdapter {
  return {
    id,
    kind: 'text',
    mode: 'mock',
    types: [type],
    async fetch({ goal, cursor }) {
      log.push(`${id}:${goal.id}:${cursor ?? '-'}`);
      const start = Number(cursor) || 0;
      const items = Array.from({ length: Math.max(0, Math.min(2, count - start)) }, (_, k): ContentItem => {
        const n = start + k;
        const tips = [0, 1, 2].map((t) => ({ title: `${goal.short} tip ${n}.${t}`, detail: 'Small and kind.' }));
        return { key: `${id}:${goal.id}:${n}`, source: id, type, goal: goal.ref, title: `${goal.short} ${type} ${n}`, body: `${goal.short} ${type} body ${n}`, meta: id, kicker: `${goal.short} ${type}`, planTitle: `Do ${n}`, takeaways: [], creator: '@demo', ...(type === 'tip' ? { tips } : null) };
      });
      return { items, cursor: String(start + 2), exhausted: start + 2 >= count };
    },
  };
}

describe('mixing', () => {
  it('keeps goals and card kinds balanced, with no kind or goal back to back', async () => {
    const { cards } = await scroll(engineWith(), { goals: ['tango', 'paris', 'run'], city: 'Mendoza' }, 20);
    const goals = share(cards, (c) => c.goalInfo.ref);
    expect(Object.keys(goals).sort()).toEqual(['paris', 'run', 'tango']);
    for (const g of Object.values(goals)) {
      expect(g).toBeGreaterThan(0.28);
      expect(g).toBeLessThan(0.39);
    }
    const types = share(cards, (c) => c.type);
    expect(types.lesson).toBeGreaterThan(0.3);
    expect(types.lesson).toBeLessThan(0.45);
    for (const t of ['tidbit', 'tip', 'school', 'event', 'nudge', 'creator', 'adjacent']) {
      expect([t, types[t] > 0.04]).toEqual([t, true]);
      expect([t, types[t] < 0.14]).toEqual([t, true]);
    }
    expect(repeats(cards, (c) => c.type)).toBe(0);
    expect(repeats(cards, (c) => c.goalInfo.ref)).toBe(0);
    // Every stretch of 12 has at least two goals and four kinds.
    for (let i = 0; i + 12 <= cards.length; i += 12) {
      const stretch = cards.slice(i, i + 12);
      expect(new Set(stretch.map((c) => c.goalInfo.ref)).size).toBeGreaterThanOrEqual(2);
      expect(new Set(stretch.map((c) => c.type)).size).toBeGreaterThanOrEqual(4);
    }
    expect(cards[0]).toMatchObject({ type: 'lesson', index: 0, lap: 0 });
    expect(cards.map((c) => c.index)).toEqual(cards.map((_, i) => i));
  });

  it('never repeats a kind with one goal, and hides local cards when asked', async () => {
    const { cards } = await scroll(engineWith(), { goals: ['pottery'], local: false }, 10);
    expect(repeats(cards, (c) => c.type)).toBe(0);
    expect(cards.some((c) => c.type === 'school' || c.type === 'event')).toBe(false);
    expect(cards.every((c) => c.goalInfo.ref === 'pottery')).toBe(true);
    const divider = cards.find((c) => c.type === 'adjacent');
    expect(divider?.nextInfo?.catalog).toBeDefined();
    expect(divider?.nextInfo?.id).not.toBe('pottery-class');
  });

  it('serves goal named cards for goals outside the demo catalog', async () => {
    const { cards } = await scroll(engineWith(), { goals: ['dance-salsa', 'learn rust', 'a goal nobody listed'], city: 'Madrid' }, 6);
    expect(new Set(cards.map((c) => c.goalInfo.ref)).size).toBe(3);
    expect(cards.filter((c) => c.type === 'lesson').some((c) => c.title.includes('Dance salsa'))).toBe(true);
    // No curated events outside the launch cities, and places only for goals with a local side.
    expect(cards.some((c) => c.type === 'event')).toBe(false);
    expect(cards.filter((c) => c.type === 'school').every((c) => c.goalInfo.ref === 'dance-salsa')).toBe(true);
    for (const item of cards.map(toFeedItem)) {
      expect(item.img).toBeTruthy();
      expect(item.goalName).toBeTruthy();
    }
  });
});

describe('dedupe', () => {
  it('shows a key once, across pages, goals and sources', async () => {
    const dupes: SourceAdapter = {
      id: 'dupes',
      kind: 'lessons',
      mode: 'mock',
      types: ['lesson'],
      async fetch({ goal, cursor }) {
        const n = Number(cursor) || 0;
        const item = (key: string, title: string): ContentItem => ({ key, source: 'dupes', type: 'lesson', goal: goal.ref, title, body: 'b', meta: 'm', kicker: 'k', planTitle: 'p', takeaways: [] });
        // "shared" comes back on every page and for every goal; "same words" has a new key each time.
        return { items: [item('shared', 'Shared video'), item(`own:${goal.id}:${n}`, `Own ${goal.id} ${n}`), item(`copy:${goal.id}:${n}`, 'Same words')], cursor: String(n + 1), exhausted: n >= 2 };
      },
    };
    const { cards } = await scroll(createFeedEngine({ adapters: [dupes], seed: 1, now: () => NOW, weights: { nudge: 0, recap: 0, future: 0, creator: 0, adjacent: 0 } }), { goals: ['tango', 'run'] }, 1, 10);
    const firstLap = cards.filter((c) => c.lap === 0);
    expect(firstLap.filter((c) => c.key === 'shared')).toHaveLength(1);
    expect(firstLap.filter((c) => c.title === 'Same words')).toHaveLength(2); // once per goal
    expect(firstLap).toHaveLength(1 + 6 + 2);
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
  });
});

describe('endless pagination', () => {
  it('never ends and never repeats an id over 40 pages of the default mocks', async () => {
    const { cards, cursors } = await scroll(engineWith(), { goals: ['tango', 'french'], city: 'Buenos Aires' }, 40);
    expect(cards).toHaveLength(480);
    expect(new Set(cards.map((c) => c.id)).size).toBe(480);
    expect(new Set(cursors).size).toBe(40);
    expect(cursors.every((c) => decodeCursor(c) !== null)).toBe(true);
    // The catalogs have run out by now: revisits keep the feed going.
    expect(cards.slice(0, 24).every((c) => c.lap === 0)).toBe(true);
    expect(cards.filter((c) => c.lap > 0).length).toBeGreaterThan(50);
    expect(new Set(cards.slice(-48).map((c) => c.type)).size).toBeGreaterThanOrEqual(8);
    for (const c of cards) expect(positiveTone(c.title).blocked || positiveTone(c.body).blocked).toBe(false);
  });

  it('recycles exhausted sources as revisits with fresh ids, without asking them again', async () => {
    const log: string[] = [];
    const adapters = [tiny('vid', 'lesson', 3, log), tiny('fact', 'tidbit', 2, log), tiny('hint', 'tip', 1, log)];
    const { cards } = await scroll(createFeedEngine({ adapters, seed: 3, now: () => NOW }), { goals: ['tango', 'run'] }, 30);
    expect(new Set(cards.map((c) => c.id)).size).toBe(360);
    const lessons = cards.filter((c) => c.type === 'lesson');
    expect(lessons.filter((c) => c.lap === 0)).toHaveLength(6);
    const again = lessons.filter((c) => c.lap > 0);
    expect(again.length).toBeGreaterThan(60);
    expect(again.every((c) => /~r\d+$/.test(c.id) && c.kicker.endsWith('· again'))).toBe(true);
    expect(Math.max(...again.map((c) => c.lap))).toBeGreaterThan(5);
    const tip = cards.find((c) => c.type === 'tip' && c.lap === 1);
    expect(tip?.title).toBe('3 tips worth repeating');
    expect(tip?.tips?.map((t) => t.title)).toHaveLength(3);
    // Each source was read to its end exactly once per goal: 2 + 1 + 1 pages, twice.
    expect(log).toHaveLength(8);
    expect(new Set(log).size).toBe(8);
  });

  it('keeps going with no sources at all, and when a source throws', async () => {
    const none = await scroll(createFeedEngine({ adapters: [], seed: 1, now: () => NOW }), { goals: ['tango'] }, 5);
    expect(new Set(none.cards.map((c) => c.id)).size).toBe(60);
    const broken: SourceAdapter = { id: 'broken', kind: 'lessons', mode: 'live', types: ['lesson'], fetch: async () => { throw new Error('down'); } };
    const some = await scroll(createFeedEngine({ adapters: [broken, tiny('fact', 'tidbit', 2)], seed: 1, now: () => NOW }), { goals: ['tango', 'run'] }, 5);
    expect(new Set(some.cards.map((c) => c.id)).size).toBe(60);
    expect(some.cards.some((c) => c.type === 'tidbit')).toBe(true);
  });

  it('answers the same cursor with the same page, and survives unknown cursors', async () => {
    const engine = engineWith();
    const req = { goals: ['tango', 'run'] };
    const first = await engine.page(req);
    const [a, b] = await Promise.all([engine.page({ ...req, cursor: first.nextCursor }), engine.page({ ...req, cursor: first.nextCursor })]);
    expect(a).toBe(b);
    const third = await engine.page({ ...req, cursor: a.nextCursor });
    expect(await engine.page({ ...req, cursor: first.nextCursor })).toBe(a);

    // A cursor from another engine (say, before a reload) or plain garbage still gets cards, with ids that cannot clash.
    const held = [...first.items, ...a.items, ...third.items].map((c) => c.id);
    for (const cursor of [first.nextCursor, 'garbage', 'so1.zz.2s']) {
      const page = await engineWith().page({ ...req, cursor });
      expect(page.items).toHaveLength(12);
      expect(page.items.some((c) => held.includes(c.id))).toBe(false);
      expect(decodeCursor(page.nextCursor)).not.toBeNull();
    }
    expect((await engineWith().page({ ...req, cursor: first.nextCursor })).items[0].index).toBe(12);
  });

  it('picks up a goal added mid feed without repeating anything', async () => {
    const engine = engineWith();
    const first = await engine.page({ goals: ['tango'] });
    const { cards } = await scroll(engine, { goals: ['tango', 'cook'] }, 0);
    expect(cards).toHaveLength(0);
    let cursor = first.nextCursor;
    const rest: EngineCard[] = [];
    for (let i = 0; i < 4; i++) {
      const page = await engine.page({ goals: ['tango', 'cook'], cursor });
      rest.push(...page.items);
      cursor = page.nextCursor;
    }
    expect(rest.filter((c) => c.goalInfo.ref === 'cook').length).toBeGreaterThan(15);
    expect(new Set([...first.items, ...rest].map((c) => c.id)).size).toBe(60);
    expect(rest[0].index).toBe(12);
  });
});

describe('determinism', () => {
  const run = async (seed: number | string) => (await scroll(engineWith(seed), { goals: ['tango', 'paris', 'run'], city: 'Mendoza' }, 12)).cards;
  it('gives the same feed for the same seed and clock', async () => {
    const [a, b] = [await run(42), await run(42)];
    expect(a).toEqual(b);
    expect(a.map(toFeedItem)).toEqual(b.map(toFeedItem));
  });
  it('gives a different order for a different seed', async () => {
    const [a, b] = [await run(42), await run(43)];
    expect(a.map((c) => c.id)).not.toEqual(b.map((c) => c.id));
  });
  it('defaults the seed to the day, from the injected clock', async () => {
    const at = (now: number) => createFeedEngine({ adapters: selectAdapters({}), now: () => now }).page({ goals: ['tango', 'run'], limit: 30 });
    const ids = async (now: number) => (await at(now)).items.map((c) => c.id);
    expect(await ids(NOW)).toEqual(await ids(NOW + 3_600_000));
    expect(await ids(NOW)).not.toEqual(await ids(NOW + 3 * 86_400_000));
  });
});

describe('content service', () => {
  afterEach(() => resetServices());

  it('returns the cards the Feed screen renders', async () => {
    const { content } = createEngineServices({ seed: 5, now: () => NOW });
    const page = await content.feedPage({ goalIds: ['tango', 'hike'], city: 'Mendoza' });
    expect(page.items).toHaveLength(12);
    for (const item of page.items) {
      expect(item).toMatchObject({ id: expect.any(String), index: expect.any(Number), title: expect.any(String), body: expect.any(String), kicker: expect.any(String), planTitle: expect.any(String), meta: expect.any(String) });
      expect(['tango', 'hike']).toContain(item.goal);
      expect(item.img).toBeTruthy();
      if (item.type === 'tip') expect(item.tipDetails).toHaveLength(3);
      if (item.type === 'school') expect(item.place?.name).toBeTruthy();
      if (item.type === 'event') expect(item.event?.day).toMatch(/^[A-Z]{3}$/);
      if (item.type === 'creator') expect(item.clips).toHaveLength(3);
      if (item.type === 'adjacent') expect(['tango', 'hike']).toContain(item.next);
    }
    const next = await content.feedPage({ goalIds: ['tango', 'hike'], city: 'Mendoza', cursor: page.nextCursor });
    expect(next.items[0].index).toBe(12);
    expect(new Set([...page.items, ...next.items].map((i) => i.id)).size).toBe(24);
  });

  it('is what the registry serves, with mocks and no network by default', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => { throw new Error('no network in tests'); });
    const { content, places } = getServices();
    let cursor: string | undefined;
    const ids = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const page = await content.feedPage({ goalIds: ['tango', 'paris', 'run'], cursor });
      page.items.forEach((item) => ids.add(item.id));
      cursor = page.nextCursor;
    }
    expect(ids.size).toBe(360);
    expect((await places.nearby({ goalId: 'dance-tango', city: 'Mendoza', limit: 3 })).map((p) => p.name)).toContain('Studio Compás');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('falls back to the demo sequence if the engine ever throws', async () => {
    const { content } = createEngineServices({
      adapters: [{ id: 'x', kind: 'lessons', mode: 'mock', types: ['lesson'], fetch: async () => ({ items: [], exhausted: true }) }],
      fallbackContent: { feedPage: async ({ cursor = 0, limit = 2 }) => ({ items: [], nextCursor: cursor + limit }) },
    });
    setServices({ content });
    expect((await getServices().content.feedPage({ goalIds: ['tango'] })).items).toHaveLength(12);
    expect(resolveGoal('tango').catalog).toBe('tango');
  });
});
