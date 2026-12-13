/**
 * AI text in the feed: the tips source and the engine use it when it is
 * there, never wait for it, ask for it sparingly, and carry on without it.
 * The "function" here is a fake Supabase client; nothing touches the network.
 */
import { createEngineServices } from '@/src/engine/service';
import { createTipsAdapter } from '@/src/services/content/adapters/tips';
import { resolveCity } from '@/src/services/content/city';
import { resolveGoal } from '@/src/services/content/goals';
import type { ContentItem, SourceAdapter, SourceRequest } from '@/src/services/content/types';

import { AI_TIPS_PER_GOAL, createFeedText } from '../feedText';
import { FALLBACK_TTL_MS, createGeminiAiService, type AiClient } from '../gemini';
import { createLocalAiService } from '../local';

type Reply = { data: unknown; error: unknown };
type Body = { op: string; locale: string; n?: number; goal?: { id?: string; name: string }; item?: { type: string; title: string } };

const NOW = Date.UTC(2026, 11, 2, 18, 0);
const req = (goal: string, over: Partial<SourceRequest> = {}): SourceRequest => ({ goal: resolveGoal(goal), locale: 'en', city: resolveCity('Mendoza'), now: NOW, ...over });

const answer = (body: Body): Reply => {
  if (body.op === 'generateTips') {
    return { data: { tips: Array.from({ length: body.n ?? 0 }, (_, i) => ({ title: `AI tip ${i + 1} for ${body.goal?.name}`, body: 'One small, kind step for this week.' })) }, error: null };
  }
  return { data: { title: `AI title for ${body.goal?.name}`.slice(0, 60), body: `AI words about: ${body.item?.title}` }, error: null };
};

/** A function that answers at once, holds every call until `release()`, or fails. */
function fakeFunction(mode: 'answer' | 'hold' | 'fail') {
  const state = { mode, time: NOW };
  const calls: Body[] = [];
  const held: (() => void)[] = [];
  const client: AiClient = {
    auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }), signInAnonymously: async () => ({ data: { session: null } }) },
    functions: {
      invoke(_name, options) {
        const body = options?.body as Body;
        calls.push(body);
        if (state.mode === 'fail') return Promise.resolve({ data: null, error: { context: { status: 500 } } });
        if (state.mode === 'answer') return Promise.resolve(answer(body));
        return new Promise<Reply>((resolve) => held.push(() => resolve(answer(body))));
      },
    },
  };
  const ai = createGeminiAiService({ client, fallback: createLocalAiService(), now: () => state.time });
  return {
    ai,
    calls,
    text: createFeedText(() => ai),
    of: (op: string) => calls.filter((c) => c.op === op),
    release: () => held.splice(0).forEach((go) => go()),
    wait: (ms: number) => void (state.time += ms),
  };
}

const flush = () => jest.advanceTimersByTimeAsync(0);

async function drain(adapter: SourceAdapter, r: SourceRequest): Promise<ContentItem[]> {
  const out: ContentItem[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const page = await adapter.fetch({ ...r, cursor });
    out.push(...page.items);
    if (page.exhausted) return out;
    cursor = page.cursor;
  }
  throw new Error('never exhausted');
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('with AI off', () => {
  it('the tips source is exactly the offline one, and nothing is asked', async () => {
    const local = createLocalAiService();
    const spy = { tips: jest.spyOn(local, 'generateTips'), copy: jest.spyOn(local, 'writeFeedText') };
    const text = createFeedText(() => local);
    for (const goal of ['tango', 'dance-salsa', 'learn the ukulele']) {
      expect(await drain(createTipsAdapter({ text }), req(goal))).toEqual(await drain(createTipsAdapter(), req(goal)));
      const first = await createTipsAdapter({ text }).fetch(req(goal));
      expect(first.cursor).toBe('8');
    }
    expect(text.tips(resolveGoal('tango'), 'en')).toBeUndefined();
    expect(text.copy(resolveGoal('tango'), { type: 'recap', title: 'Your week so far', body: 'x' }, 'en', true)).toEqual({ asked: false });
    expect(spy.tips).not.toHaveBeenCalled();
    expect(spy.copy).not.toHaveBeenCalled();
  });

  it('a missing service is the same as off', () => {
    const text = createFeedText(() => undefined);
    expect(text.tips(resolveGoal('tango'), 'en')).toBeUndefined();
    expect(text.copy(resolveGoal('tango'), { type: 'recap', title: 't', body: 'b' }, 'en', true)).toEqual({ asked: false });
  });
});

describe('the tips source with AI on', () => {
  it('deals the mock tips at once, asks once, and deals the AI tips when they are here', async () => {
    const fn = fakeFunction('hold');
    const adapter = createTipsAdapter({ text: fn.text });
    const mock = await createTipsAdapter().fetch(req('tango'));

    // The function has not answered. The page is the mock page, now.
    const first = await adapter.fetch(req('tango'));
    expect(first).toEqual(mock);
    await flush();
    expect(fn.of('generateTips')).toEqual([{ op: 'generateTips', locale: 'en', goal: { id: 'dance-tango', name: 'Dance tango' }, n: AI_TIPS_PER_GOAL }]);
    // The demo goals' tidbits are checked facts: none of them is sent to be reworded.
    expect(fn.of('writeFeedText')).toEqual([]);

    // Asked again while the answer is still on its way: no second call.
    expect(await adapter.fetch(req('tango'))).toEqual(mock);
    await flush();
    expect(fn.calls).toHaveLength(1);

    fn.release();
    await flush();
    const next = await adapter.fetch(req('tango', { cursor: first.cursor }));
    const ai = next.items.filter((i) => i.key.includes(':ai:'));
    expect(ai.map((i) => i.key)).toEqual(['tips:dance-tango:ai:en:0', 'tips:dance-tango:ai:en:1']);
    expect(next.items.slice(0, 2)).toEqual(ai);
    expect(ai[0]).toMatchObject({ type: 'tip', source: 'tips', goal: 'tango', meta: 'Written with AI for your goal', title: '3 tips written for you' });
    expect(ai[0].tips).toEqual([1, 2, 3].map((n) => ({ title: `AI tip ${n} for Dance tango`, detail: 'One small, kind step for this week.' })));
    expect(ai[1].tips?.map((t) => t.title)).toEqual([4, 5, 6].map((n) => `AI tip ${n} for Dance tango`));
    // The rest of the page is the mock stream, where it left off; the cursor remembers the AI cards are dealt.
    expect(next.items.slice(2)).toEqual((await createTipsAdapter().fetch(req('tango', { cursor: first.cursor }))).items);
    expect(next.cursor).toBe('16+ai');
    const after = await adapter.fetch(req('tango', { cursor: next.cursor }));
    expect(after.items.some((i) => i.key.includes(':ai:'))).toBe(false);
    expect(after.exhausted).toBe(true);
    // One call for the goal and language, however many pages were read.
    expect(fn.calls).toHaveLength(1);
  });

  it('asks per goal and per language, in that language', async () => {
    const fn = fakeFunction('answer');
    const adapter = createTipsAdapter({ text: fn.text });
    await adapter.fetch(req('tango'));
    await adapter.fetch(req('tango', { locale: 'es' }));
    await adapter.fetch(req('run'));
    await flush();
    expect(fn.of('generateTips').map((c) => [c.locale, c.goal?.name])).toEqual([['en', 'Dance tango'], ['es', 'Bailar tango'], ['en', 'Run a 10k']]);
    const es = await adapter.fetch(req('tango', { locale: 'es' }));
    expect(es.items[0]).toMatchObject({ key: 'tips:dance-tango:ai:es:0', title: '3 consejos escritos para ti', meta: 'Escrito con IA para tu meta' });
    for (let i = 0; i < 5; i++) await adapter.fetch(req('tango'));
    await flush();
    expect(fn.of('generateTips')).toHaveLength(3);
  });

  it('stays on the mock tips when the function fails, and does not keep asking', async () => {
    const fn = fakeFunction('fail');
    const adapter = createTipsAdapter({ text: fn.text });
    const mock = await drain(createTipsAdapter(), req('tango'));
    expect(await drain(adapter, req('tango'))).toEqual(mock);
    await flush();
    // Long after the short-lived fallback has left the cache: still one call for this goal in this run of the app.
    fn.wait(FALLBACK_TTL_MS * 10);
    expect(await drain(adapter, req('tango'))).toEqual(mock);
    await flush();
    expect(fn.of('generateTips')).toHaveLength(1);
  });

  it('rewords a few template tidbits per page for goals without a catalog', async () => {
    const fn = fakeFunction('answer');
    const adapter = createTipsAdapter({ text: fn.text });
    const mock = await createTipsAdapter().fetch(req('learn the ukulele'));
    const first = await adapter.fetch(req('learn the ukulele'));
    // Dealt as the templates wrote them; two of the four tidbits on the page were sent to be reworded.
    expect(first.items).toEqual(mock.items);
    await flush();
    expect(fn.of('writeFeedText')).toHaveLength(2);
    expect(fn.of('writeFeedText')[0]).toMatchObject({ op: 'writeFeedText', locale: 'en', item: { type: 'tidbit', title: 'Worth knowing' } });

    // The next time those cards are dealt, the two that came back are used, and two more are asked for.
    const again = await adapter.fetch(req('learn the ukulele'));
    const tidbits = again.items.filter((i) => i.type === 'tidbit');
    expect(tidbits.filter((i) => i.sourceNote === 'Written with AI')).toHaveLength(2);
    expect(tidbits[0]).toMatchObject({ key: mock.items[0].key, body: 'AI words about: Worth knowing', sourceNote: 'Written with AI' });
    expect(tidbits.filter((i) => i.sourceNote === 'A ScrollOnward note')).toHaveLength(2);
    await flush();
    expect(fn.of('writeFeedText')).toHaveLength(4);
  });
});

describe('the feed with AI on', () => {
  const feed = (fn: ReturnType<typeof fakeFunction>) => createEngineServices({ seed: 5, now: () => NOW, text: fn.text }).content;
  const plain = () => createEngineServices({ seed: 5, now: () => NOW }).content;

  async function scroll(content: ReturnType<typeof plain>, pages: number, goalIds = ['tango', 'run']) {
    const items = [];
    let cursor: string | undefined;
    for (let p = 0; p < pages; p++) {
      const page = await content.feedPage({ goalIds, cursor, limit: 12, city: 'Mendoza', locale: 'en' });
      expect(page.items).toHaveLength(12);
      expect(typeof page.nextCursor).toBe('string');
      items.push(...page.items);
      cursor = page.nextCursor;
    }
    return items;
  }

  it('never waits for the function: every page is dealt while it has not answered', async () => {
    const fn = fakeFunction('hold');
    const items = await scroll(feed(fn), 8);
    // Nothing came back, so this is the same feed as with AI off, card for card.
    expect(items).toEqual(await scroll(plain(), 8));
    await flush();
    // One tips call per goal and language, however long the scroll.
    expect(fn.of('generateTips').map((c) => c.goal?.id).sort()).toEqual(['dance-tango', 'run-10k']);
    // Copy is asked for sparingly: one call per recap wording per goal.
    expect(fn.of('writeFeedText').length).toBeLessThanOrEqual(4);
    expect(new Set(fn.of('writeFeedText').map((c) => `${c.goal?.id}|${c.item?.title}`)).size).toBe(fn.of('writeFeedText').length);
  });

  it('asks for at most a few pieces of copy per page', async () => {
    const fn = fakeFunction('hold');
    const content = feed(fn);
    let cursor: string | undefined;
    let before = 0;
    for (let p = 0; p < 10; p++) {
      const page = await content.feedPage({ goalIds: ['learn the ukulele', 'dance-salsa', 'learn-guitar'], cursor, limit: 12, locale: 'en' });
      cursor = page.nextCursor;
      await flush();
      const now = fn.of('writeFeedText').length;
      // Two from the engine's own cards, and two per page of each goal's text source it had to read.
      expect(now - before).toBeLessThanOrEqual(8);
      before = now;
    }
    expect(fn.of('generateTips')).toHaveLength(3);
  });

  it('uses the AI tips and recap copy in the next feed, once they are here', async () => {
    const fn = fakeFunction('answer');
    const content = feed(fn);
    await scroll(content, 8);
    await flush();
    const later = await scroll(content, 8);
    const tips = later.filter((i) => i.type === 'tip' && i.meta === 'Written with AI for your goal');
    expect(tips.length).toBeGreaterThan(0);
    expect(tips[0].tipDetails?.[0].title).toMatch(/^AI tip \d for (Dance tango|Run a 10k)$/);
    const recaps = later.filter((i) => i.type === 'recap');
    expect(recaps.length).toBeGreaterThan(0);
    expect(recaps.some((i) => /^AI title for /.test(i.title))).toBe(true);
    // Card ids are still unique, and the mix is still a mix.
    expect(new Set(later.map((i) => i.id)).size).toBe(later.length);
    expect(new Set(later.map((i) => i.type)).size).toBeGreaterThan(5);
  });

  it('stays endless and unchanged when the function only fails', async () => {
    const fn = fakeFunction('fail');
    const items = await scroll(feed(fn), 30);
    expect(items).toHaveLength(360);
    expect(items).toEqual(await scroll(plain(), 30));
    expect(items.some((i) => /AI/.test(i.title))).toBe(false);
    await flush();
    expect(fn.of('generateTips')).toHaveLength(2);
  });
});
