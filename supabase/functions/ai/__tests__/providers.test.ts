import { DEFAULT_ANTHROPIC_MODEL, THINKING_HEADROOM_TOKENS, anthropicSchema, buildAnthropicRequest, callAnthropic, readAnthropicResponse, resolveAnthropicModel } from '../anthropic';
import { AiError } from '../errors';
import type { FetchLike } from '../gemini';
import { DEFAULT_OPENROUTER_MODEL, buildOpenRouterRequest, callOpenRouter, isAnthropicModel, readOpenRouterResponse, resolveOpenRouterModel } from '../openrouter';
import { selectProvider } from '../provider';
import { buildPrompt } from '../prompts';
import type { ModelPrompt } from '../schema';

const KEY = 'test-key-not-a-real-one';
const PROMPT: ModelPrompt = {
  system: 'Be kind.',
  user: 'tango',
  schema: { type: 'object', properties: { goals: { type: 'array', maxItems: 3, items: { type: 'object', properties: { confidence: { type: 'number', minimum: 0, maximum: 1 } } } } }, required: ['goals'], additionalProperties: false },
  temperature: 0.2,
  maxOutputTokens: 512,
};

type Call = { url: string; init: Parameters<FetchLike>[1] };

function fakeFetch(reply: (call: Call) => { status?: number; body?: unknown } | Promise<never>) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const { status = 200, body } = await reply({ url, init });
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (body === 'NOT_JSON') throw new SyntaxError('Unexpected token');
        return body;
      },
    };
  };
  return { fetch, calls };
}

const code = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    expect(error).toBeInstanceOf(AiError);
    return error as AiError;
  }
  throw new Error('expected the call to throw');
};

const orAnswer = (value: unknown, finish = 'stop') => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(value) }, finish_reason: finish }] });
const anAnswer = (value: unknown, stop = 'end_turn') => ({ type: 'message', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(value) }], stop_reason: stop });

describe('provider selection', () => {
  it('defaults to gemini', () => {
    expect(selectProvider({})).toEqual({ provider: 'gemini', apiKey: '', model: undefined });
    expect(selectProvider({ GEMINI_API_KEY: 'g' })).toMatchObject({ provider: 'gemini', apiKey: 'g' });
    expect(selectProvider({ GEMINI_API_KEY: 'g', OPENROUTER_API_KEY: 'o', ANTHROPIC_API_KEY: 'a' })).toMatchObject({ provider: 'gemini', apiKey: 'g' });
  });

  it('auto-picks the provider whose key is the only one set', () => {
    expect(selectProvider({ OPENROUTER_API_KEY: 'o' })).toMatchObject({ provider: 'openrouter', apiKey: 'o' });
    expect(selectProvider({ ANTHROPIC_API_KEY: 'a' })).toMatchObject({ provider: 'anthropic', apiKey: 'a' });
    expect(selectProvider({ OPENROUTER_API_KEY: '  ' , ANTHROPIC_API_KEY: 'a' })).toMatchObject({ provider: 'anthropic' });
    // Both, no Gemini: the Fable route.
    expect(selectProvider({ OPENROUTER_API_KEY: 'o', ANTHROPIC_API_KEY: 'a' })).toMatchObject({ provider: 'anthropic', apiKey: 'a' });
  });

  it('honours an explicit AI_PROVIDER, in any case, and passes its model secret', () => {
    expect(selectProvider({ AI_PROVIDER: ' OpenRouter ', GEMINI_API_KEY: 'g', OPENROUTER_API_KEY: 'o', OPENROUTER_MODEL: 'x/y' })).toEqual({ provider: 'openrouter', apiKey: 'o', model: 'x/y' });
    expect(selectProvider({ AI_PROVIDER: 'anthropic', GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a', ANTHROPIC_MODEL: 'claude-x' })).toEqual({ provider: 'anthropic', apiKey: 'a', model: 'claude-x' });
    expect(selectProvider({ AI_PROVIDER: 'gemini', OPENROUTER_API_KEY: 'o', GEMINI_API_KEY: 'g' })).toMatchObject({ provider: 'gemini', apiKey: 'g' });
    // Explicit, but its key is missing: still that provider, with no key (the handler answers ai_unavailable).
    expect(selectProvider({ AI_PROVIDER: 'anthropic', GEMINI_API_KEY: 'g' })).toMatchObject({ provider: 'anthropic', apiKey: '' });
  });

  it('turns everything off with AI_PROVIDER=local, and refuses a misspelt value', () => {
    expect(selectProvider({ AI_PROVIDER: 'local', GEMINI_API_KEY: 'g' })).toMatchObject({ provider: 'local', apiKey: '' });
    expect(selectProvider({ AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'a' }).provider).toBeNull();
  });
});

describe('openrouter', () => {
  it('posts to chat completions with a bearer key and asks for JSON in our schema', () => {
    const { url, init } = buildOpenRouterRequest(KEY, DEFAULT_OPENROUTER_MODEL, PROMPT);
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY });
    expect(init.headers['X-Title']).toBe('ScrollOnward');
    expect(url).not.toContain(KEY);
    expect(init.body).not.toContain(KEY);
    const body = JSON.parse(init.body);
    expect(body.model).toBe('google/gemini-3.8-flash');
    expect(body.messages).toEqual([{ role: 'system', content: 'Be kind.' }, { role: 'user', content: 'tango' }]);
    expect(body.response_format).toEqual({ type: 'json_schema', json_schema: { name: 'scrollonward_answer', strict: true, schema: PROMPT.schema } });
    expect(body).toMatchObject({ temperature: 0.2, max_tokens: 512 });
  });

  it('leaves out temperature for Claude models, which OpenRouter cannot route with it, and gives them thinking room', () => {
    const body = JSON.parse(buildOpenRouterRequest(KEY, 'anthropic/claude-fable-5.2', PROMPT).init.body);
    expect(body.model).toBe('anthropic/claude-fable-5.2');
    expect(body.temperature).toBeUndefined();
    expect(body.max_tokens).toBe(PROMPT.maxOutputTokens + THINKING_HEADROOM_TOKENS);
    expect(isAnthropicModel('google/gemini-3.8-flash')).toBe(false);
  });

  it('takes an OPENROUTER_MODEL override only when it looks like an OpenRouter id', () => {
    expect(resolveOpenRouterModel(undefined)).toBe(DEFAULT_OPENROUTER_MODEL);
    expect(resolveOpenRouterModel(' google/gemini-3.5-flash-lite ')).toBe('google/gemini-3.5-flash-lite');
    expect(resolveOpenRouterModel('anthropic/claude-fable-5.2')).toBe('anthropic/claude-fable-5.2');
    expect(resolveOpenRouterModel('../../x')).toBe(DEFAULT_OPENROUTER_MODEL);
    expect(resolveOpenRouterModel('gemini-3.8-flash')).toBe(DEFAULT_OPENROUTER_MODEL);
  });

  it('returns the parsed JSON', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: orAnswer({ goals: [] }) }));
    await expect(callOpenRouter({ apiKey: KEY, model: 'google/gemini-3.5-flash-lite', prompt: PROMPT, fetch })).resolves.toEqual({ goals: [] });
    expect(JSON.parse(calls[0].init.body).model).toBe('google/gemini-3.5-flash-lite');
    expect(calls[0].init.signal).toBeDefined();
  });

  it('does not call out without a key', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: orAnswer({}) }));
    for (const apiKey of [undefined, '', '  ']) expect((await code(callOpenRouter({ apiKey, prompt: PROMPT, fetch }))).code).toBe('ai_unavailable');
    expect(calls).toHaveLength(0);
  });

  it('maps 401 and 429 to ai_unavailable, other failures to upstream_error, and never leaks the key', async () => {
    const failing = (status: number, body: unknown = { error: { message: 'key ' + KEY } }) => code(callOpenRouter({ apiKey: KEY, prompt: PROMPT, fetch: fakeFetch(() => ({ status, body })).fetch }));
    expect((await failing(401)).code).toBe('ai_unavailable');
    expect(await failing(429)).toMatchObject({ code: 'ai_unavailable', retryAfter: 30 });
    expect((await failing(402)).code).toBe('upstream_error');
    expect((await failing(500)).code).toBe('upstream_error');
    for (const status of [401, 429, 500]) expect((await failing(status)).message).not.toContain(KEY);
    expect((await failing(200, 'NOT_JSON')).code).toBe('upstream_error');
    const down = fakeFetch(() => Promise.reject(new Error('boom ' + KEY)));
    const error = await code(callOpenRouter({ apiKey: KEY, prompt: PROMPT, fetch: down.fetch }));
    expect(error.code).toBe('upstream_error');
    expect(error.message).not.toContain(KEY);
  });

  it('reads content parts and fenced JSON, and maps errors in a 200 body', () => {
    const read = (json: unknown) => {
      try {
        return readOpenRouterResponse(json);
      } catch (error) {
        return (error as AiError).code;
      }
    };
    expect(read({ choices: [{ message: { content: [{ type: 'text', text: '{"goals":' }, { type: 'text', text: '[]}' }] }, finish_reason: 'stop' }] })).toEqual({ goals: [] });
    expect(read({ choices: [{ message: { content: '\`\`\`json\n{"goals":[]}\n\`\`\`' } }] })).toEqual({ goals: [] });
    expect(read({ error: { code: 401, message: 'bad key' } })).toBe('ai_unavailable');
    expect(read({ error: { code: 429 } })).toBe('ai_unavailable');
    expect(read({ error: { code: 502 } })).toBe('upstream_error');
    expect(read({ choices: [{ message: { content: '' }, finish_reason: 'content_filter' }] })).toBe('blocked');
    expect(read({ choices: [{ message: { refusal: 'no' } }] })).toBe('blocked');
    for (const bad of [null, {}, { choices: [] }, orAnswer({ goals: [] }, 'length'), { choices: [{ message: { content: 'Sure!' } }] }]) expect(read(bad)).toBe('bad_model_output');
  });
});

describe('anthropic', () => {
  it('posts to the Messages API with x-api-key and the version header, pinned to claude-fable-5-2', () => {
    expect(DEFAULT_ANTHROPIC_MODEL).toBe('claude-fable-5-2');
    const { url, init } = buildAnthropicRequest(KEY, DEFAULT_ANTHROPIC_MODEL, PROMPT);
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' });
    expect(url + init.body).not.toContain(KEY);
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: 'claude-fable-5-2', system: 'Be kind.', messages: [{ role: 'user', content: 'tango' }] });
    expect(body.max_tokens).toBeGreaterThan(PROMPT.maxOutputTokens);
    expect(body.output_config.effort).toBe('low');
    expect(body.output_config.format.type).toBe('json_schema');
    expect(body.temperature).toBeUndefined();
  });

  it('drops the schema keywords structured outputs reject, keeping them as a description note', () => {
    const s = anthropicSchema(PROMPT.schema) as Record<string, any>;
    const goals = s.properties.goals;
    expect(goals.maxItems).toBeUndefined();
    expect(goals.description).toContain('maxItems: 3');
    expect(goals.items.properties.confidence).toMatchObject({ type: 'number' });
    expect(goals.items.properties.confidence.minimum).toBeUndefined();
    expect(s.additionalProperties).toBe(false);
    expect(anthropicSchema({ type: 'array', minItems: 0 })).toEqual({ type: 'array', minItems: 0 });
    // The real prompts' schemas come out without any rejected keyword.
    for (const req of [
      { op: 'guessGoals', locale: 'en', input: { kind: 'text', text: 'tango' } },
      { op: 'generateTips', locale: 'en', goal: { name: 'Run' }, n: 3 },
    ] as const) {
      const text = JSON.stringify(anthropicSchema(buildPrompt(req as never, [{ id: 'dance-tango', name: 'Dance tango', area: 'dance' }]).schema));
      expect(text).not.toMatch(/"(minimum|maximum|maxItems|minLength|maxLength)":/);
    }
  });

  it('takes an ANTHROPIC_MODEL override only when it looks like a model id', () => {
    expect(resolveAnthropicModel('')).toBe(DEFAULT_ANTHROPIC_MODEL);
    expect(resolveAnthropicModel(' claude-opus-5-5 ')).toBe('claude-opus-5-5');
    expect(resolveAnthropicModel('../v1')).toBe(DEFAULT_ANTHROPIC_MODEL);
  });

  it('returns the parsed JSON, skipping thinking blocks', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: anAnswer({ goals: [{ goalId: 'dance-tango' }] }) }));
    await expect(callAnthropic({ apiKey: KEY, prompt: PROMPT, fetch })).resolves.toEqual({ goals: [{ goalId: 'dance-tango' }] });
    expect(calls[0].init.headers['x-api-key']).toBe(KEY);
  });

  it('does not call out without a key', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: anAnswer({}) }));
    expect((await code(callAnthropic({ apiKey: undefined, prompt: PROMPT, fetch }))).code).toBe('ai_unavailable');
    expect(calls).toHaveLength(0);
  });

  it('maps 401 and 429 to ai_unavailable, 529 and bad bodies to upstream_error, and never leaks the key', async () => {
    const failing = (status: number, body: unknown = { error: { message: 'key ' + KEY } }) => code(callAnthropic({ apiKey: KEY, prompt: PROMPT, fetch: fakeFetch(() => ({ status, body })).fetch }));
    expect((await failing(401)).code).toBe('ai_unavailable');
    expect((await failing(403)).code).toBe('ai_unavailable');
    expect(await failing(429)).toMatchObject({ code: 'ai_unavailable', retryAfter: 30 });
    expect((await failing(529)).code).toBe('upstream_error');
    expect((await failing(500)).code).toBe('upstream_error');
    expect((await failing(200, 'NOT_JSON')).code).toBe('upstream_error');
    for (const status of [401, 429, 500]) expect((await failing(status)).message).not.toContain(KEY);
  });

  it('reports refusals as blocked and unreadable answers as bad_model_output', () => {
    const read = (json: unknown) => {
      try {
        return readAnthropicResponse(json);
      } catch (error) {
        return (error as AiError).code;
      }
    };
    expect(read(anAnswer({}, 'refusal'))).toBe('blocked');
    expect(read(anAnswer({ a: 1 }, 'max_tokens'))).toBe('bad_model_output');
    expect(read({ content: [{ type: 'text', text: 'Sure!' }], stop_reason: 'end_turn' })).toBe('bad_model_output');
    expect(read({ content: [], stop_reason: 'end_turn' })).toBe('bad_model_output');
    expect(read({ type: 'error', error: { type: 'overloaded_error' } })).toBe('upstream_error');
    expect(read(null)).toBe('bad_model_output');
  });
});
