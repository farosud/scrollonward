/** The handler with each provider chosen by the secrets. Every outside thing is faked; no network. */
import type { FetchLike } from '../gemini';
import { createAiHandler, type HandlerDeps, type HttpIn } from '../handler';
import { createMemoryLimiter } from '../ratelimit';

const NOW = Date.UTC(2026, 11, 14, 15, 0, 20);
const TAXONOMY = [{ id: 'dance-tango', name: 'Dance tango', area: 'dance' }];
const GOALS = { goals: [{ kind: 'taxonomy', goalId: 'dance-tango', label: '', confidence: 0.9, reason: 'tango' }] };

const geminiAnswer = (v: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(v) }] }, finishReason: 'STOP' }] });
const orAnswer = (v: unknown) => ({ choices: [{ message: { content: JSON.stringify(v) }, finish_reason: 'stop' }] });
const anAnswer = (v: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(v) }], stop_reason: 'end_turn' });

function setup(env: Record<string, string | undefined>, reply: { status?: number; body?: unknown } = {}) {
  const sent: { url: string; headers: Record<string, string>; body: any }[] = [];
  const hits: string[] = [];
  const fetch: FetchLike = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const status = reply.status ?? 200;
    return { ok: status < 300, status, json: async () => reply.body ?? (url.includes('anthropic') ? anAnswer(GOALS) : url.includes('openrouter') ? orAnswer(GOALS) : geminiAnswer(GOALS)) };
  };
  const handle = createAiHandler({
    env: () => env,
    getUser: async (token) => (token === 'good-token' ? 'user-1' : null),
    hit: async (_u, op) => {
      hits.push(op);
      return 0;
    },
    memory: createMemoryLimiter(),
    fetch,
    now: () => NOW,
    taxonomy: TAXONOMY,
  } satisfies HandlerDeps);
  return { handle, sent, hits };
}

const req = (body: unknown): HttpIn => ({ method: 'POST', headers: { get: (n) => ({ authorization: 'Bearer good-token', 'content-type': 'application/json' })[n.toLowerCase()] ?? null }, text: async () => JSON.stringify(body) });
const GUESS = { op: 'guessGoals', locale: 'en', input: { kind: 'text', text: 'I want to dance tango' } };
const TIPS = { op: 'generateTips', locale: 'en', goal: { name: 'Dance tango' }, n: 2 };
const json = (out: { body: string | null }) => JSON.parse(out.body ?? 'null');

describe('the handler picks the provider from the secrets', () => {
  it('still uses Gemini by default', async () => {
    const { handle, sent } = setup({ GEMINI_API_KEY: 'g-key' });
    expect((await handle(req(GUESS))).status).toBe(200);
    expect(sent[0].url).toContain('generativelanguage.googleapis.com');
  });

  it('uses OpenRouter when only its key is set, and returns the same validated goals', async () => {
    const { handle, sent, hits } = setup({ OPENROUTER_API_KEY: 'or-key' });
    const out = await handle(req(GUESS));
    expect(out.status).toBe(200);
    expect(json(out)).toEqual({ op: 'guessGoals', goals: [{ kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.9, reason: 'tango' }] });
    expect(sent[0].url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(sent[0].headers.Authorization).toBe('Bearer or-key');
    expect(sent[0].body.model).toBe('google/gemini-3.8-flash');
    // Rate limiting is unchanged: counted once, before the model call.
    expect(hits).toEqual(['guessGoals']);
  });

  it('uses Anthropic (Fable) when AI_PROVIDER=anthropic, even if a Gemini key is set', async () => {
    const { handle, sent } = setup({ AI_PROVIDER: 'anthropic', GEMINI_API_KEY: 'g-key', ANTHROPIC_API_KEY: 'an-key' });
    const out = await handle(req(GUESS));
    expect(out.status).toBe(200);
    expect(json(out).goals[0].goalId).toBe('dance-tango');
    expect(sent[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(sent[0].headers['x-api-key']).toBe('an-key');
    expect(sent[0].body.model).toBe('claude-fable-5-2');
  });

  it('writes tips through Anthropic and checks them the same way', async () => {
    const tips = { safe: true, tips: [{ title: 'Book a class', body: 'Try one beginner class this week.' }, { title: 'Practice at home', body: 'Ten minutes a day is plenty.' }] };
    const { handle } = setup({ ANTHROPIC_API_KEY: 'an-key' }, { body: anAnswer(tips) });
    const out = await handle(req(TIPS));
    expect(out.status).toBe(200);
    expect(json(out).tips).toHaveLength(2);
  });

  it('holds OpenRouter and Anthropic answers to the same schema as Gemini', async () => {
    for (const env of [{ OPENROUTER_API_KEY: 'or-key' }, { ANTHROPIC_API_KEY: 'an-key' }]) {
      const body = 'OPENROUTER_API_KEY' in env ? orAnswer({ goals: 'tango' }) : anAnswer({ goals: 'tango' });
      const out = await setup(env, { body }).handle(req(GUESS));
      expect([out.status, json(out)]).toEqual([502, { error: 'bad_model_output' }]);
    }
  });

  it('answers 503 ai_unavailable for local, a missing key, a bad key, or a misspelt provider', async () => {
    const cases: [Record<string, string | undefined>, { status?: number }?][] = [
      [{ AI_PROVIDER: 'local', GEMINI_API_KEY: 'g-key', ANTHROPIC_API_KEY: 'an-key' }],
      [{ AI_PROVIDER: 'anthropic', OPENROUTER_API_KEY: 'or-key' }],
      [{ AI_PROVIDER: 'openrouter', GEMINI_API_KEY: 'g-key' }],
      [{ AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'an-key' }],
      [{}],
      [{ ANTHROPIC_API_KEY: 'an-key' }, { status: 401 }],
      [{ OPENROUTER_API_KEY: 'or-key' }, { status: 401 }],
    ];
    for (const [env, reply] of cases) {
      const { handle, sent, hits } = setup(env, reply);
      const out = await handle(req(GUESS));
      expect([out.status, json(out)]).toEqual([503, { error: 'ai_unavailable' }]);
      if (!reply) {
        expect(sent).toHaveLength(0);
        expect(hits).toHaveLength(0);
      }
    }
  });

  it('answers 503 when the provider rate limits the project', async () => {
    for (const env of [{ OPENROUTER_API_KEY: 'or-key' }, { ANTHROPIC_API_KEY: 'an-key' }]) {
      const out = await setup(env, { status: 429 }).handle(req(GUESS));
      expect([out.status, json(out)]).toEqual([503, { error: 'ai_unavailable' }]);
      expect(out.headers['Retry-After']).toBe('30');
    }
  });
});
