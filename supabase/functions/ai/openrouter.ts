/**
 * Everything that knows the OpenRouter wire format lives here, and nowhere
 * else. OpenRouter speaks the OpenAI chat completions format:
 *   POST {OPENROUTER_BASE_URL}/chat/completions
 *   header Authorization: Bearer <key>
 *   optional headers HTTP-Referer and X-Title (the app's name on OpenRouter)
 *
 * Like `gemini.ts`, its callers only see `callOpenRouter(prompt) -> parsed
 * JSON`, and that JSON then goes through the same `normalize.ts` and
 * `mapping.ts` checks as the Gemini path.
 *
 * `fetch` is injected, so tests never touch the network. The key is sent in
 * the header only: never in the URL, the body, an error or a log line.
 */
import { AiError, upstreamError } from './errors.ts';
import { anthropicSchema, THINKING_HEADROOM_TOKENS } from './anthropic.ts';
import type { FetchLike } from './gemini.ts';
import { isRecord, type JsonSchema, type ModelPrompt } from './schema.ts';

/**
 * The pinned model: OpenRouter's "google/gemini-3.8-flash" (Google: Gemini 3.8
 * Flash), the same model the Gemini path is pinned to. It was listed on
 * https://openrouter.ai/api/v1/models on 2026-12-14, with `response_format`
 * and `structured_outputs` supported, at $0.825 per million input tokens and
 * $4.125 per million output tokens. To change it, edit this constant, or set
 * the optional `OPENROUTER_MODEL` function secret.
 */
export const DEFAULT_OPENROUTER_MODEL = 'google/gemini-3.8-flash';

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

/** Sent as HTTP-Referer and X-Title. Not secret, and not required. */
export const OPENROUTER_REFERER = 'https://github.com/farosud/scrollonward';
export const OPENROUTER_TITLE = 'ScrollOnward';

export const DEFAULT_TIMEOUT_MS = 7000;

/**
 * Claude models on OpenRouter (for example `anthropic/claude-fable-5.2`) do not
 * take `temperature`: with `provider.require_parameters` OpenRouter then finds no
 * endpoint and answers 404, which the function turns into 503 ai_unavailable.
 * They also think, and thinking tokens count toward max_tokens, so they get the
 * same headroom and the longer timeout as the direct Anthropic path.
 */
export const ANTHROPIC_TIMEOUT_MS = 12000;

export function isAnthropicModel(model: string): boolean {
  return /^~?anthropic\//.test(model);
}

/** `provider/model`, with an optional leading `~` or trailing `:variant`. Keeps a typo from being sent as a model. */
const MODEL_ID = /^~?[a-z0-9][a-z0-9._-]{0,63}\/[a-z0-9][a-z0-9._:-]{0,95}$/;

/** The override when it looks like an OpenRouter model id, the pinned model otherwise. */
export function resolveOpenRouterModel(override?: string | null): string {
  const id = (override ?? '').trim();
  return MODEL_ID.test(id) ? id : DEFAULT_OPENROUTER_MODEL;
}

export type OpenRouterRequest = { url: string; init: { method: 'POST'; headers: Record<string, string>; body: string } };

export function buildOpenRouterRequest(apiKey: string, model: string, prompt: ModelPrompt): OpenRouterRequest {
  const resolved = resolveOpenRouterModel(model);
  const claude = isAnthropicModel(resolved);
  return {
    url: `${OPENROUTER_BASE_URL}/chat/completions`,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': OPENROUTER_REFERER,
        'X-Title': OPENROUTER_TITLE,
      },
      body: JSON.stringify({
        model: resolved,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
        // Claude on OpenRouter rejects `temperature` (see isAnthropicModel).
        ...(claude ? {} : { temperature: prompt.temperature }),
        max_tokens: claude ? prompt.maxOutputTokens + THINKING_HEADROOM_TOKENS : prompt.maxOutputTokens,
        // Same schema the Gemini path sends as responseJsonSchema; Claude gets it without the keywords its structured outputs reject.
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'scrollonward_answer', strict: true, schema: claude ? anthropicSchema(prompt.schema as JsonSchema) : prompt.schema },
        },
        // Only route to providers that honour every parameter above (so the schema is enforced, not ignored).
        provider: { require_parameters: true },
      }),
    },
  };
}

/** A provider error inside a 200 body, by its code, mapped like an HTTP status. */
function bodyError(error: unknown): AiError {
  const code = isRecord(error) ? error.code : undefined;
  const status = typeof code === 'number' ? code : typeof code === 'string' && /^\d{3}$/.test(code) ? Number(code) : 0;
  if (status === 401 || status === 402 || status === 403 || status === 404 || status === 429) return upstreamError(status === 402 ? 403 : status);
  return new AiError('upstream_error', { detail: status ? `upstream ${status} in body` : 'error in body' });
}

/**
 * The JSON value the model wrote, out of a chat completions response.
 * Throws `blocked` when the answer was stopped by a content filter or the
 * model refused, and `bad_model_output` when there is no complete JSON to
 * read (no choice, a cut-off answer, empty text, text that does not parse).
 */
export function readOpenRouterResponse(json: unknown): unknown {
  if (!isRecord(json)) throw new AiError('bad_model_output', { detail: 'response is not an object' });
  // Some upstream failures come back as 200 with an "error" object and no choices.
  if (json.error !== undefined && json.error !== null && !Array.isArray(json.choices)) throw bodyError(json.error);
  const choice = Array.isArray(json.choices) ? json.choices[0] : undefined;
  if (!isRecord(choice)) throw new AiError('bad_model_output', { detail: 'no choice' });
  if (isRecord(choice.error) && choice.error) throw bodyError(choice.error);
  const finish = typeof choice.finish_reason === 'string' ? choice.finish_reason : '';
  if (finish === 'content_filter') throw new AiError('blocked', { detail: 'finish content_filter' });
  if (finish && finish !== 'stop') throw new AiError('bad_model_output', { detail: `finish ${finish}` });

  const message = isRecord(choice.message) ? choice.message : {};
  if (typeof message.refusal === 'string' && message.refusal) throw new AiError('blocked', { detail: 'refusal' });
  const content = message.content;
  const text = (typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.filter((p): p is Record<string, unknown> => isRecord(p) && typeof p.text === 'string').map((p) => p.text as string).join('')
      : ''
  ).trim();
  if (!text) throw new AiError('bad_model_output', { detail: 'empty text' });
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  } catch {
    throw new AiError('bad_model_output', { detail: 'text is not JSON' });
  }
}

export type OpenRouterCall = {
  apiKey: string | undefined;
  /** `OPENROUTER_MODEL`, when set. */
  model?: string | null;
  prompt: ModelPrompt;
  fetch: FetchLike;
  timeoutMs?: number;
};

/** Asks the model and returns the parsed JSON it wrote. The value is NOT trusted yet: see `normalize.ts`. */
export async function callOpenRouter(call: OpenRouterCall): Promise<unknown> {
  const apiKey = (call.apiKey ?? '').trim();
  if (!apiKey) throw new AiError('ai_unavailable', { detail: 'no key' });
  const { url, init } = buildOpenRouterRequest(apiKey, resolveOpenRouterModel(call.model), call.prompt);

  const abort = new AbortController();
  const fallbackTimeout = isAnthropicModel(resolveOpenRouterModel(call.model)) ? ANTHROPIC_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => abort.abort(), call.timeoutMs ?? fallbackTimeout);
  let res: Awaited<ReturnType<FetchLike>>;
  let json: unknown;
  try {
    res = await call.fetch(url, { ...init, signal: abort.signal });
    if (!res.ok) throw upstreamError(res.status);
    json = await res.json();
  } catch (error) {
    if (error instanceof AiError) throw error;
    // A timeout, a dropped connection or a body that is not JSON. The cause is not passed on: it may quote the request.
    throw new AiError('upstream_error', { detail: abort.signal.aborted ? 'timeout' : 'network' });
  } finally {
    clearTimeout(timer);
  }
  return readOpenRouterResponse(json);
}
