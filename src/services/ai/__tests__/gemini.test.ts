/** The Gemini adapter against a fake Supabase client: no network, no real function. */
import { AI_FUNCTION, AI_TTL_MS, AUTH_RETRY_MS, DEFAULT_TIMEOUTS, FALLBACK_TTL_MS, createGeminiAiService, type AiClient, type FallbackReason } from '../gemini';
import { createLocalAiService, localGuess } from '../local';
import { aiEnabled, createAiService } from '../select';
import type { AiGoalService } from '../types';

type Reply = { data: unknown; error: unknown };
type Body = Record<string, unknown>;

const TANGO = { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.93, reason: 'The title is a tango lesson.' };
const GOALS: Reply = { data: { op: 'guessGoals', goals: [TANGO] }, error: null };
const TEXT = { kind: 'text', text: 'I want to feel strong and run 10k without stopping' } as const;

/** What `functions.invoke` gives back for a non-2xx: an error whose `context` is the Response. */
const httpError = (status: number, headers: Record<string, string> = {}): Reply => ({
  data: null,
  error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: { status, headers: { get: (name: string) => headers[name] ?? null } } },
});

function setup(opts: { reply?: (body: Body) => Reply | Promise<Reply>; session?: boolean; signIn?: 'ok' | 'refused' | 'throws'; timeouts?: Partial<Record<'guessGoals' | 'writeFeedText' | 'generateTips', number>> } = {}) {
  let session: unknown = opts.session === false ? null : { access_token: 'user-token' };
  let time = Date.UTC(2026, 11, 13, 15, 0, 0);
  const invoked: { name: string; body: Body }[] = [];
  const fallbacks: [string, FallbackReason][] = [];
  const count = { signIn: 0 };
  const client: AiClient = {
    auth: {
      async getSession() {
        return { data: { session } };
      },
      async signInAnonymously() {
        count.signIn += 1;
        if (opts.signIn === 'throws') throw new Error('network');
        if (opts.signIn === 'ok') {
          session = { access_token: 'anon-user-token' };
          return { data: { session }, error: null };
        }
        return { data: { session: null }, error: new Error('Anonymous sign-ins are disabled') };
      },
    },
    functions: {
      async invoke(name, options) {
        invoked.push({ name, body: options?.body ?? {} });
        return (opts.reply ?? (() => GOALS))(options?.body ?? {});
      },
    },
  };
  const ai = createGeminiAiService({
    client,
    fallback: createLocalAiService(),
    now: () => time,
    timeouts: opts.timeouts,
    onFallback: (op, reason) => fallbacks.push([op, reason]),
  });
  return { ai, invoked, fallbacks, count, wait: (ms: number) => void (time += ms) };
}

describe('guessGoals through the function', () => {
  it('invokes "ai" with a clean body and returns the model\'s goals', async () => {
    const { ai, invoked, fallbacks } = setup();
    const result = await ai.guessGoals({ kind: 'link', url: ' https://www.youtube.com/watch?v=abc ', title: '  Tango   para principiantes ', description: '', author: 'Escuela', locale: 'es' });
    expect(invoked).toEqual([
      { name: AI_FUNCTION, body: { op: 'guessGoals', locale: 'es', input: { kind: 'link', url: 'https://www.youtube.com/watch?v=abc', title: 'Tango para principiantes', author: 'Escuela' } } },
    ]);
    expect(result).toEqual({ goals: [TANGO], source: 'ai', band: 'high', note: 'The title is a tango lesson.' });
    expect(result.local).toBeUndefined();
    expect(fallbacks).toEqual([]);
  });

  it('clips what it sends to the function\'s limits', async () => {
    const { ai, invoked } = setup();
    await ai.guessGoals({ kind: 'text', text: 'run '.repeat(500) });
    const sent = (invoked[0].body.input as { text: string }).text;
    expect(sent.length).toBeLessThanOrEqual(600);
    expect(sent.endsWith('…')).toBe(true);
  });

  it('maps goal ids onto the app\'s taxonomy: known kept, unknown made custom, at most 3, no repeats', async () => {
    const goals = [
      { kind: 'taxonomy', goalId: 'run-10k', confidence: 0.5, reason: 'r' },
      { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.9, reason: 't' },
      // An id from a newer taxonomy than this build ships: never passed on as an id.
      { kind: 'taxonomy', goalId: 'learn-theremin', confidence: 0.8, reason: 'n' },
    ];
    const { ai } = setup({ reply: () => ({ data: { goals }, error: null }) });
    expect((await ai.guessGoals(TEXT)).goals).toEqual([
      { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.9, reason: 't' },
      { kind: 'custom', label: 'Learn theremin', confidence: 0.8, reason: 'n' },
      { kind: 'taxonomy', goalId: 'run-10k', confidence: 0.5, reason: 'r' },
    ]);

    const custom = setup({
      reply: () => ({ data: { goals: [{ kind: 'custom', label: 'Bailar tango', confidence: 0.7, reason: '' }, { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.6, reason: '' }, { kind: 'custom', label: 'Learn the ukulele', confidence: 0.4, reason: '' }] }, error: null }),
    });
    // A custom goal named like a taxonomy goal (in either language) is that goal, listed once.
    expect((await custom.ai.guessGoals(TEXT)).goals).toEqual([
      { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.7, reason: '' },
      { kind: 'custom', label: 'Learn the ukulele', confidence: 0.4, reason: '' },
    ]);
  });

  it('gives a band from the AI confidences, and takes "no goal" for an answer', async () => {
    const band = async (confidences: number[]) => {
      const ids = ['dance-tango', 'run-10k', 'learn-french'];
      const { ai } = setup({ reply: () => ({ data: { goals: confidences.map((confidence, i) => ({ kind: 'taxonomy', goalId: ids[i], confidence, reason: '' })) }, error: null }) });
      return (await ai.guessGoals(TEXT)).band;
    };
    expect(await band([0.95])).toBe('high');
    expect(await band([0.9, 0.85])).toBe('medium');
    expect(await band([0.6, 0.2])).toBe('medium');
    expect(await band([0.3])).toBe('low');
    // The model saw no goal (or would not name one): that stands. It is not handed to the local guesser.
    const none = setup({ reply: () => ({ data: { goals: [] }, error: null }) });
    expect(await none.ai.guessGoals(TEXT)).toEqual({ goals: [], source: 'ai', band: 'low' });
    expect(none.fallbacks).toEqual([]);
  });
});

describe('fallback to the local guesser', () => {
  const local = localGuess(TEXT);

  async function fallsBack(opts: Parameters<typeof setup>[0], reason: FallbackReason) {
    const s = setup(opts);
    const result = await s.ai.guessGoals(TEXT);
    expect(result).toEqual(local);
    expect(result.source).toBe('local');
    expect(result.goals[0]).toMatchObject({ kind: 'taxonomy', goalId: 'run-10k' });
    expect(s.fallbacks).toEqual([['guessGoals', reason]]);
    return s;
  }

  it('on an invoke that throws or reports a fetch error', async () => {
    await fallsBack({ reply: () => Promise.reject(new Error('Network request failed')) }, 'invoke_error');
    await fallsBack({ reply: () => ({ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' } }) }, 'invoke_error');
  });

  it('on any non-2xx', async () => {
    for (const status of [400, 401, 404, 422, 500, 502, 503]) await fallsBack({ reply: () => httpError(status) }, 'http_error');
  });

  it('when rate limited, and then leaves the function alone until Retry-After has passed', async () => {
    const s = await fallsBack({ reply: () => httpError(429, { 'Retry-After': '120' }) }, 'rate_limited');
    expect(s.invoked).toHaveLength(1);
    // Another drop, inside the two minutes: answered locally, without a call.
    const other = await s.ai.guessGoals({ kind: 'text', text: 'learn french' });
    expect(other.source).toBe('local');
    expect(s.invoked).toHaveLength(1);
    expect(s.fallbacks[1]).toEqual(['guessGoals', 'paused']);
    s.wait(121_000);
    await s.ai.guessGoals({ kind: 'text', text: 'learn to cook' });
    expect(s.invoked).toHaveLength(2);
  });

  it('on a timeout', async () => {
    jest.useFakeTimers();
    try {
      const s = setup({ reply: () => new Promise<Reply>(() => undefined) });
      const pending = s.ai.guessGoals(TEXT);
      let settled = false;
      void pending.then(() => (settled = true));
      await jest.advanceTimersByTimeAsync(DEFAULT_TIMEOUTS.guessGoals - 1);
      expect(settled).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual(local);
      expect(s.fallbacks).toEqual([['guessGoals', 'timeout']]);
      expect(DEFAULT_TIMEOUTS).toEqual({ guessGoals: 6000, writeFeedText: 8000, generateTips: 8000 });

      // The timeout is per op and can be set.
      const quick = setup({ reply: () => new Promise<Reply>(() => undefined), timeouts: { guessGoals: 50 } });
      const fast = quick.ai.guessGoals(TEXT);
      await jest.advanceTimersByTimeAsync(50);
      expect((await fast).source).toBe('local');
    } finally {
      jest.useRealTimers();
    }
  });

  it('on a body that is not JSON', async () => {
    await fallsBack({ reply: () => ({ data: '<html>502 Bad Gateway</html>', error: null }) }, 'invalid_json');
  });

  it('on JSON that does not pass the schema', async () => {
    for (const data of [null, {}, { goals: 'dance-tango' }, { goals: [{ ...TANGO, confidence: 'high' }] }, { goals: [{ ...TANGO, kind: 'goal' }] }, { goals: [TANGO, TANGO, TANGO, TANGO] }, { goals: [{ ...TANGO, goalId: '../etc' }] }, { op: 'generateTips', tips: [] }]) {
      await fallsBack({ reply: () => ({ data, error: null }) }, 'invalid_response');
    }
    // The same answer as a JSON string is read, then held to the same schema.
    await fallsBack({ reply: () => ({ data: '{"goals":"nope"}', error: null }) }, 'invalid_response');
  });

  it('when there is nothing to send', async () => {
    const s = setup();
    expect((await s.ai.guessGoals({ kind: 'text', text: '   ' })).source).toBe('local');
    expect((await s.ai.guessGoals({ kind: 'link', url: 'not a url' })).source).toBe('local');
    expect(s.invoked).toEqual([]);
  });

  it('answers the other two ops with the mock copy', async () => {
    const s = setup({ reply: () => httpError(500) });
    const goal = { id: 'dance-tango', name: 'Dance tango' };
    const mock = createLocalAiService();
    expect(await s.ai.generateTips(goal, 3)).toEqual(await mock.generateTips(goal, 3));
    const item = { type: 'recap' as const, title: 'Your week so far', body: 'Dance tango is getting closer.' };
    expect(await s.ai.writeFeedText(goal, item)).toEqual({ title: item.title, body: item.body, source: 'mock' });
    expect(s.fallbacks).toEqual([['generateTips', 'http_error'], ['writeFeedText', 'http_error']]);
  });
});

describe('the session', () => {
  it('signs in anonymously once when there is none, then calls the function', async () => {
    const s = setup({ session: false, signIn: 'ok' });
    const [a, b] = await Promise.all([s.ai.guessGoals(TEXT), s.ai.guessGoals({ kind: 'text', text: 'learn french' })]);
    expect([a.source, b.source]).toEqual(['ai', 'ai']);
    expect(s.count.signIn).toBe(1);
    await s.ai.guessGoals({ kind: 'text', text: 'cook more' });
    expect(s.count.signIn).toBe(1);
    expect(s.invoked).toHaveLength(3);
  });

  it('falls back when sign-in fails, and remembers that for a while', async () => {
    for (const signIn of ['refused', 'throws'] as const) {
      const s = setup({ session: false, signIn });
      expect((await s.ai.guessGoals(TEXT)).source).toBe('local');
      expect(s.fallbacks).toEqual([['guessGoals', 'no_session']]);
      expect(s.count.signIn).toBe(1);
      // Other drops in the next minutes do not try to sign in again, and never reach the function.
      await s.ai.guessGoals({ kind: 'text', text: 'learn french' });
      await s.ai.guessGoals({ kind: 'text', text: 'cook more' });
      expect(s.count.signIn).toBe(1);
      expect(s.invoked).toEqual([]);
      s.wait(AUTH_RETRY_MS + 1);
      await s.ai.guessGoals({ kind: 'text', text: 'read more books' });
      expect(s.count.signIn).toBe(2);
    }
  });
});

describe('the cache', () => {
  it('does not invoke again for the same input', async () => {
    const s = setup();
    const first = await s.ai.guessGoals(TEXT);
    const second = await s.ai.guessGoals({ ...TEXT });
    expect(second).toBe(first);
    expect(s.invoked).toHaveLength(1);
  });

  it('keys on op, locale and the input with case and spacing folded', async () => {
    const s = setup();
    await s.ai.guessGoals({ kind: 'text', text: 'Learn French' });
    await s.ai.guessGoals({ kind: 'text', text: '  learn   FRENCH ' });
    expect(s.invoked).toHaveLength(1);
    await s.ai.guessGoals({ kind: 'text', text: 'Learn French', locale: 'es' });
    await s.ai.guessGoals({ kind: 'voice', transcript: 'Learn French' });
    await s.ai.guessGoals({ kind: 'text', text: 'Learn Frenchh' });
    expect(s.invoked).toHaveLength(4);
    // A URL is case sensitive, its title is not.
    await s.ai.guessGoals({ kind: 'link', url: 'https://youtu.be/AbC', title: 'Tango' });
    await s.ai.guessGoals({ kind: 'link', url: 'https://youtu.be/AbC', title: 'TANGO' });
    await s.ai.guessGoals({ kind: 'link', url: 'https://youtu.be/abc', title: 'Tango' });
    expect(s.invoked).toHaveLength(6);
  });

  it('shares one call between identical requests in flight', async () => {
    let release: (r: Reply) => void = () => undefined;
    const s = setup({ reply: () => new Promise<Reply>((r) => (release = r)) });
    const both = Promise.all([s.ai.guessGoals(TEXT), s.ai.guessGoals(TEXT)]);
    // Let both calls get as far as the function before it answers.
    await new Promise((r) => setTimeout(r, 0));
    expect(s.invoked).toHaveLength(1);
    release(GOALS);
    const [a, b] = await both;
    expect(a).toBe(b);
    expect(s.invoked).toHaveLength(1);
  });

  it('asks again once an answer is old', async () => {
    const s = setup();
    await s.ai.guessGoals(TEXT);
    s.wait(AI_TTL_MS.guessGoals - 1000);
    await s.ai.guessGoals(TEXT);
    expect(s.invoked).toHaveLength(1);
    s.wait(2000);
    await s.ai.guessGoals(TEXT);
    expect(s.invoked).toHaveLength(2);
  });

  it('keeps a fallback only briefly, and never keeps the error', async () => {
    let fail = true;
    const s = setup({ reply: () => (fail ? httpError(502) : GOALS) });
    expect((await s.ai.guessGoals(TEXT)).source).toBe('local');
    // Straight away: the local answer again, without hammering a function that just failed.
    expect((await s.ai.guessGoals(TEXT)).source).toBe('local');
    expect(s.invoked).toHaveLength(1);
    fail = false;
    s.wait(FALLBACK_TTL_MS + 1);
    // Half a minute on, the model is asked again, and its answer replaces the stand-in.
    expect((await s.ai.guessGoals(TEXT)).source).toBe('ai');
    expect((await s.ai.guessGoals(TEXT)).source).toBe('ai');
    expect(s.invoked).toHaveLength(2);
  });
});

describe('writeFeedText and generateTips', () => {
  const goal = { id: 'run-10k', name: 'Run a 10k' };
  const item = { type: 'recap' as const, title: 'Your week so far', body: 'Run a 10k is getting closer.' };
  const tips = [1, 2, 3].map((n) => ({ title: `Tip ${n}`, body: 'Small and kind.' }));

  it('return AI copy, cached, and offer it through peek', async () => {
    const s = setup({ reply: (body) => ({ data: body.op === 'generateTips' ? { tips } : { title: 'One more easy run', body: 'Ten minutes counts.' }, error: null }) });
    expect(s.ai.peek?.feedText(goal, item)).toBeUndefined();
    expect(s.ai.peek?.tips(goal, 3)).toBeUndefined();

    expect(await s.ai.writeFeedText(goal, item, 'en')).toEqual({ title: 'One more easy run', body: 'Ten minutes counts.', source: 'ai' });
    expect(await s.ai.generateTips(goal, 3, 'en')).toEqual({ tips, source: 'ai' });
    expect(s.invoked.map((c) => c.body)).toEqual([
      { op: 'writeFeedText', locale: 'en', goal, item },
      { op: 'generateTips', locale: 'en', goal, n: 3 },
    ]);
    await s.ai.writeFeedText(goal, item, 'en');
    await s.ai.generateTips(goal, 3, 'en');
    expect(s.invoked).toHaveLength(2);

    expect(s.ai.peek?.feedText(goal, item, 'en')).toEqual({ title: 'One more easy run', body: 'Ten minutes counts.' });
    expect(s.ai.peek?.tips(goal, 3, 'en')).toEqual(tips);
    // Another language or another count is another answer.
    expect(s.ai.peek?.tips(goal, 3, 'es')).toBeUndefined();
    expect(s.ai.peek?.tips(goal, 2, 'en')).toBeUndefined();
  });

  it('do not offer a fallback through peek', async () => {
    const s = setup({ reply: () => httpError(500) });
    expect((await s.ai.generateTips(goal, 3)).source).toBe('mock');
    expect((await s.ai.writeFeedText(goal, item)).source).toBe('mock');
    expect(s.ai.peek?.tips(goal, 3)).toBeUndefined();
    expect(s.ai.peek?.feedText(goal, item)).toBeUndefined();
  });

  it('fall back on copy the schema or the tone guard would not show', async () => {
    const bad = async (data: unknown, reason: FallbackReason) => {
      const s = setup({ reply: () => ({ data, error: null }) });
      expect((await s.ai.writeFeedText(goal, item)).source).toBe('mock');
      expect(s.fallbacks).toEqual([['writeFeedText', reason]]);
    };
    await bad({ title: 't'.repeat(61), body: 'ok' }, 'invalid_response');
    await bad({ title: 'ok', body: 'b'.repeat(181) }, 'invalid_response');
    await bad({ title: 'ok' }, 'invalid_response');
    await bad({ title: 'Read this', body: 'More at https://example.com/x' }, 'invalid_response');
    await bad({ title: 'Stop being lazy', body: 'You are pathetic if you skip a run.' }, 'tone');

    const short = setup({ reply: () => ({ data: { tips: tips.slice(0, 2) }, error: null }) });
    expect((await short.ai.generateTips(goal, 3)).source).toBe('mock');
    expect(short.fallbacks).toEqual([['generateTips', 'invalid_response']]);
    const harsh = setup({ reply: () => ({ data: { tips: [tips[0], tips[1], { title: 'Burn fat fast', body: 'No excuses.' }] }, error: null }) });
    expect((await harsh.ai.generateTips(goal, 3)).source).toBe('mock');
    expect(harsh.fallbacks).toEqual([['generateTips', 'tone']]);
  });

  it('clamp the number of tips to what the function allows', async () => {
    const six = Array.from({ length: 6 }, (_, n) => ({ title: `Tip ${n}`, body: 'Small and kind.' }));
    const s = setup({ reply: () => ({ data: { tips: six }, error: null }) });
    expect((await s.ai.generateTips(goal, 40)).tips).toHaveLength(6);
    expect(s.invoked[0].body.n).toBe(6);
  });
});

describe('createAiService', () => {
  const fake = () => setup().ai;
  const isLocal = (ai: AiGoalService) => ai.peek === undefined;

  it('reads the flag: "1" or "true" is on, everything else is off', () => {
    for (const on of ['1', 'true', 'TRUE', ' 1 ']) expect(aiEnabled(on)).toBe(true);
    for (const off of [undefined, '', '0', 'false', 'yes', 'on', 'off']) expect(aiEnabled(off)).toBe(false);
  });

  it('is the local service when the flag is off, without even asking for a client', async () => {
    const client = jest.fn(() => null);
    const ai = createAiService({ enabled: false, client });
    expect(isLocal(ai)).toBe(true);
    expect(client).not.toHaveBeenCalled();
    expect(await ai.guessGoals(TEXT)).toEqual(localGuess(TEXT));
  });

  it('is the local service when the flag is on but there is no client', async () => {
    const ai = createAiService({ enabled: true, client: () => null });
    expect(isLocal(ai)).toBe(true);
    expect((await ai.guessGoals(TEXT)).source).toBe('local');
  });

  it('is the Gemini service when the flag is on and there is a client', async () => {
    const invoke = jest.fn(async () => GOALS);
    const client: AiClient = { auth: { getSession: async () => ({ data: { session: {} } }), signInAnonymously: async () => ({ data: { session: {} } }) }, functions: { invoke } };
    const ai = createAiService({ enabled: true, client: () => client });
    expect(isLocal(ai)).toBe(false);
    expect((await ai.guessGoals(TEXT)).source).toBe('ai');
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(isLocal(fake())).toBe(false);
  });
});
