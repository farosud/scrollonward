/** The whole request pipeline, with every outside thing faked. No Deno, no network. */
import type { FetchLike } from '../gemini';
import { CORS_HEADERS, byteLength, createAiHandler, type HandlerDeps, type HttpIn, type LogLine } from '../handler';
import { createMemoryLimiter } from '../ratelimit';
import { LIMITS } from '../schema';

const KEY = 'test-key-not-a-real-one';
const NOW = Date.UTC(2026, 11, 13, 15, 0, 20);
const TAXONOMY = [
  { id: 'dance-tango', name: 'Dance tango', area: 'dance' },
  { id: 'run-10k', name: 'Run a 10k', area: 'fitness' },
];

const answer = (value: unknown, finishReason = 'STOP') => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] }, finishReason }] });

type Setup = Partial<HandlerDeps> & { model?: unknown; modelStatus?: number; key?: string | undefined };

function setup(over: Setup = {}) {
  const sent: { url: string; headers: Record<string, string>; body: { generationConfig: Record<string, unknown>; contents: { parts: { text: string }[] }[]; systemInstruction: { parts: { text: string }[] } } }[] = [];
  const logs: LogLine[] = [];
  const hits: [string, string, { perMinute: number; perDay: number }][] = [];
  const fetch: FetchLike = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const status = over.modelStatus ?? 200;
    return { ok: status < 300, status, json: async () => over.model ?? answer({ goals: [] }) };
  };
  const handle = createAiHandler({
    env: () => ({ GEMINI_API_KEY: 'key' in over ? over.key : KEY }),
    getUser: async (token) => (token === 'good-token' ? 'user-1' : null),
    hit: async (user, op, limits) => {
      hits.push([user, op, limits]);
      return 0;
    },
    memory: createMemoryLimiter(),
    fetch,
    now: () => NOW,
    taxonomy: TAXONOMY,
    log: (line) => logs.push(line),
    ...over,
  });
  return { handle, sent, logs, hits };
}

function request(body: unknown, opts: { method?: string; token?: string | null; headers?: Record<string, string> } = {}): HttpIn {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const headers: Record<string, string> = { 'content-type': 'application/json', ...opts.headers };
  if (opts.token !== null) headers.authorization = `Bearer ${opts.token ?? 'good-token'}`;
  return { method: opts.method ?? 'POST', headers: { get: (name) => headers[name.toLowerCase()] ?? null }, text: async () => text };
}

const GUESS = { op: 'guessGoals', locale: 'en', input: { kind: 'text', text: 'I want to dance tango' } };
const json = (out: { body: string | null }) => JSON.parse(out.body ?? 'null');

describe('a good request', () => {
  it('guesses goals: asks the pinned model, checks the answer against the taxonomy, answers 200', async () => {
    const model = answer({
      goals: [
        { kind: 'taxonomy', goalId: 'dance-tango', label: '', confidence: 0.93, reason: 'It says tango.' },
        { kind: 'taxonomy', goalId: 'invented-goal', label: '', confidence: 0.4, reason: '' },
      ],
    });
    const { handle, sent, logs, hits } = setup({ model });
    const out = await handle(request(GUESS));
    expect(out.status).toBe(200);
    expect(json(out)).toEqual({
      op: 'guessGoals',
      goals: [
        { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.93, reason: 'It says tango.' },
        { kind: 'custom', label: 'Invented goal', confidence: 0.4, reason: '' },
      ],
    });
    expect(out.headers).toMatchObject({ ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
    expect(sent[0].headers['x-goog-api-key']).toBe(KEY);
    expect(sent[0].body.generationConfig).toMatchObject({ responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } });
    expect(sent[0].body.generationConfig.responseJsonSchema).toBeDefined();
    expect(sent[0].body.systemInstruction.parts[0].text).toContain('dance-tango = Dance tango');
    expect(sent[0].body.contents[0].parts[0].text).toContain('I want to dance tango');

    // Counted once, for the signed-in user, with this op's limits.
    expect(hits).toEqual([['user-1', 'guessGoals', { perMinute: 20, perDay: 300 }]]);
    // The log line has the op, the status and the timing: no text, no token, no key.
    expect(logs).toEqual([{ op: 'guessGoals', limiter: 'db', status: 200, ms: 0 }]);
    expect(JSON.stringify(logs)).not.toMatch(/tango|good-token|test-key/);
  });

  it('writes feed text and tips', async () => {
    const copy = setup({ model: answer({ safe: true, title: 'One easy run this week', body: 'Ten minutes at a pace you can chat at.' }) });
    const out = await copy.handle(request({ op: 'writeFeedText', locale: 'es', goal: { id: 'run-10k', name: 'Correr 10k' }, item: { type: 'recap', title: 'Tu semana', body: 'Vas bien.' } }));
    expect(out.status).toBe(200);
    expect(json(out)).toEqual({ op: 'writeFeedText', title: 'One easy run this week', body: 'Ten minutes at a pace you can chat at.' });
    expect(copy.hits[0][1]).toBe('writeFeedText');
    expect(copy.sent[0].body.systemInstruction.parts[0].text).toContain('Spanish');

    const tips = setup({ model: answer({ safe: true, tips: [{ title: 'Lay out your shoes', body: 'The night before.' }, { title: 'Walk breaks count', body: 'They are part of the plan.' }] }) });
    const tipsOut = await tips.handle(request({ op: 'generateTips', goal: { name: 'Run a 10k' }, n: 2 }));
    expect(tipsOut.status).toBe(200);
    expect(json(tipsOut).tips).toHaveLength(2);
    expect(tips.hits[0]).toEqual(['user-1', 'generateTips', { perMinute: 10, perDay: 100 }]);
  });

  it('uses the GEMINI_MODEL secret when it is set', async () => {
    const { handle, sent } = setup({ env: () => ({ GEMINI_API_KEY: KEY, GEMINI_MODEL: 'gemini-next-flash' }) });
    await handle(request(GUESS));
    expect(sent[0].url).toContain('/models/gemini-next-flash:generateContent');
  });
});

describe('what never reaches the model', () => {
  it('answers the CORS preflight without auth', async () => {
    const { handle, sent } = setup();
    const out = await handle(request('', { method: 'OPTIONS', token: null }));
    expect(out).toEqual({ status: 204, headers: CORS_HEADERS, body: null });
    expect(sent).toHaveLength(0);
  });

  it('refuses other methods, and callers who are not signed in', async () => {
    const { handle, sent, hits } = setup();
    expect((await handle(request(GUESS, { method: 'GET' }))).status).toBe(405);
    for (const req of [request(GUESS, { token: null }), request(GUESS, { token: 'the-anon-key' }), request(GUESS, { headers: { authorization: 'Basic abc' }, token: null })]) {
      const out = await handle(req);
      expect(out.status).toBe(401);
      expect(json(out)).toEqual({ error: 'unauthorized' });
      expect(out.headers['Access-Control-Allow-Origin']).toBe('*');
    }
    // A broken auth check is a refusal, not a pass.
    const broken = setup({ getUser: async () => Promise.reject(new Error('auth down')) });
    expect((await broken.handle(request(GUESS))).status).toBe(401);
    expect(sent).toHaveLength(0);
    expect(hits).toHaveLength(0);
  });

  it('answers a clean 503 when the key is missing, so the client falls back', async () => {
    for (const key of [undefined, '', '  ']) {
      const { handle, sent, hits } = setup({ key });
      const out = await handle(request(GUESS));
      expect(out.status).toBe(503);
      expect(json(out)).toEqual({ error: 'ai_unavailable' });
      expect(sent).toHaveLength(0);
      // Nothing was spent from the user's allowance either.
      expect(hits).toHaveLength(0);
    }
  });

  it('rejects bodies that are too big, not JSON or not one of the ops', async () => {
    const { handle, sent, hits } = setup();
    const status = async (body: unknown, headers?: Record<string, string>) => {
      const out = await handle(request(body, { headers }));
      return [out.status, json(out).error];
    };
    expect(await status(GUESS, { 'content-length': String(LIMITS.bodyBytes + 1) })).toEqual([413, 'payload_too_large']);
    expect(await status({ op: 'guessGoals', input: { kind: 'text', text: 'ñ'.repeat(LIMITS.bodyBytes) } })).toEqual([413, 'payload_too_large']);
    expect(await status('{"op": "guessGoals", ')).toEqual([400, 'bad_request']);
    expect(await status('')).toEqual([400, 'bad_request']);
    expect(await status({ op: 'chat', messages: [] })).toEqual([400, 'bad_request']);
    expect(await status({ op: 'guessGoals', input: { kind: 'text', text: 'x'.repeat(LIMITS.text + 1) } })).toEqual([400, 'bad_request']);
    expect(await status({ op: 'generateTips', goal: { name: 'Run' }, n: 50 })).toEqual([400, 'bad_request']);
    expect(sent).toHaveLength(0);
    expect(hits).toHaveLength(0);
    expect(byteLength('añ€😀')).toBe(1 + 2 + 3 + 4);
  });
});

describe('rate limits', () => {
  it('answers 429 with Retry-After when ai_hit says the user is over', async () => {
    const { handle, sent, logs } = setup({ hit: async () => 37 });
    const out = await handle(request(GUESS));
    expect(out.status).toBe(429);
    expect(json(out)).toEqual({ error: 'rate_limited' });
    expect(out.headers['Retry-After']).toBe('37');
    expect(sent).toHaveLength(0);
    expect(logs[0]).toMatchObject({ op: 'guessGoals', status: 429, error: 'rate_limited', limiter: 'db' });
  });

  it('falls back to the in-memory limiter when the database call fails, and still serves', async () => {
    const limits = { guessGoals: { perMinute: 2, perDay: 100 }, writeFeedText: { perMinute: 2, perDay: 100 }, generateTips: { perMinute: 2, perDay: 100 } };
    for (const hit of [async () => Promise.reject(new Error('db down')), async () => ({ unexpected: true }), async () => null]) {
      const { handle, sent, logs } = setup({ hit, limits });
      expect((await handle(request(GUESS))).status).toBe(200);
      expect((await handle(request(GUESS))).status).toBe(200);
      const third = await handle(request(GUESS));
      expect(third.status).toBe(429);
      expect(third.headers['Retry-After']).toBe('40');
      expect(sent).toHaveLength(2);
      expect(logs.map((l) => l.limiter)).toEqual(['memory', 'memory', 'memory']);
    }
  });
});

describe('when the model does not help', () => {
  it('answers 502 bad_model_output for output off the schema, with no retry', async () => {
    for (const model of [answer({ goals: 'tango' }), answer({ goals: [{ kind: 'taxonomy', goalId: 'dance-tango', confidence: 'very' }] }), { candidates: [{ content: { parts: [{ text: 'not json' }] }, finishReason: 'STOP' }] }, answer({ goals: [] }, 'MAX_TOKENS'), {}]) {
      const { handle, sent } = setup({ model });
      const out = await handle(request(GUESS));
      expect(out.status).toBe(502);
      expect(json(out)).toEqual({ error: 'bad_model_output' });
      expect(sent).toHaveLength(1);
    }
    const tips = setup({ model: answer({ safe: true, tips: [{ title: 'Only one', body: 'But three were asked for.' }] }) });
    expect(json(await tips.handle(request({ op: 'generateTips', goal: { name: 'Run a 10k' }, n: 3 })))).toEqual({ error: 'bad_model_output' });
  });

  it('gives no goal, not an error, when a drop is blocked for safety', async () => {
    for (const model of [{ promptFeedback: { blockReason: 'SAFETY' } }, { candidates: [{ finishReason: 'SAFETY' }] }]) {
      const { handle } = setup({ model });
      const out = await handle(request(GUESS));
      expect(out.status).toBe(200);
      expect(json(out)).toEqual({ op: 'guessGoals', goals: [] });
    }
  });

  it('answers 422 blocked when copy or tips are refused, by the filter or by the model itself', async () => {
    const copy = { op: 'writeFeedText', goal: { name: 'Something unsafe' }, item: { type: 'recap', title: 'Your week' } };
    for (const model of [{ promptFeedback: { blockReason: 'SAFETY' } }, answer({ safe: false, title: '', body: '' })]) {
      const out = await setup({ model }).handle(request(copy));
      expect(out.status).toBe(422);
      expect(json(out)).toEqual({ error: 'blocked' });
    }
    const tips = await setup({ model: answer({ safe: false, tips: [] }) }).handle(request({ op: 'generateTips', goal: { name: 'Something unsafe' }, n: 3 }));
    expect(tips.status).toBe(422);
  });

  it('maps upstream failures, and never leaks the key or the upstream text', async () => {
    const cases: [number, number, string][] = [[429, 503, 'ai_unavailable'], [500, 502, 'upstream_error'], [503, 502, 'upstream_error'], [403, 503, 'ai_unavailable']];
    for (const [modelStatus, status, error] of cases) {
      const { handle, logs } = setup({ modelStatus, model: { error: { message: `API key ${KEY} invalid` } } });
      const out = await handle(request(GUESS));
      expect([out.status, json(out)]).toEqual([status, { error }]);
      expect(out.body).not.toContain(KEY);
      expect(JSON.stringify(logs)).not.toContain(KEY);
    }
    const down = setup({ fetch: async () => Promise.reject(new Error(`socket hang up ${KEY}`)) });
    const out = await down.handle(request(GUESS));
    expect([out.status, json(out)]).toEqual([502, { error: 'upstream_error' }]);
    expect(JSON.stringify(down.logs)).not.toContain(KEY);
  });

  it('answers 500 internal, and nothing else, if something unexpected throws', async () => {
    const { handle } = setup({ env: () => { throw new Error(`secret ${KEY}`); } });
    const out = await handle(request(GUESS));
    expect([out.status, json(out)]).toEqual([500, { error: 'internal' }]);
  });
});
