/**
 * Everything that knows the Anthropic Messages API wire format lives here, and
 * nowhere else. This is the direct route to Claude Fable 5.2 (not through
 * OpenRouter):
 *   POST {ANTHROPIC_BASE_URL}/v1/messages
 *   headers x-api-key: <key>, anthropic-version: 2023-06-01
 *
 * JSON comes back through structured outputs (`output_config.format` of type
 * `json_schema`), with the same schema the other providers get, minus the few
 * keywords Anthropic's structured outputs reject (see `anthropicSchema`).
 *
 * Like `gemini.ts`, its callers only see `callAnthropic(prompt) -> parsed
 * JSON`, and that JSON then goes through the same `normalize.ts` and
 * `mapping.ts` checks as the Gemini path.
 *
 * `fetch` is injected, so tests never touch the network. The key is sent in
 * the header only: never in the URL, the body, an error or a log line.
 */
import { AiError, upstreamError } from './errors.ts';
import type { FetchLike } from './gemini.ts';
import { isRecord, type JsonSchema, type ModelPrompt } from './schema.ts';

/**
 * The pinned model: "claude-fable-5-2", the Claude API ID listed for Claude
 * Fable 5.2 on platform.claude.com/docs/en/models/overview on 2026-12-14
 * ($8 per million input tokens, $40 per million output tokens). To change it,
 * edit this constant, or set the optional `ANTHROPIC_MODEL` function secret.
 */
export const DEFAULT_ANTHROPIC_MODEL = 'claude-fable-5-2';

export const ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
export const ANTHROPIC_VERSION = '2023-06-01';

/**
 * Fable 5.2 thinks adaptively, and thinking tokens count toward max_tokens, so
 * the prompt's own output budget gets this much room on top. Effort "low"
 * suits these short, well-specified tasks (Anthropic's Fable 5.2 prompting guide).
 */
export const THINKING_HEADROOM_TOKENS = 4096;
export const EFFORT = 'low';

/** Thinking makes Fable slower than Flash, so it gets a little longer than the 7 s of the other providers. */
export const DEFAULT_TIMEOUT_MS = 12000;

const MODEL_ID = /^[a-z0-9][a-z0-9.-]{0,95}$/;

/** The override when it looks like a model id, the pinned model otherwise. */
export function resolveAnthropicModel(override?: string | null): string {
  const id = (override ?? '').trim();
  return MODEL_ID.test(id) ? id : DEFAULT_ANTHROPIC_MODEL;
}

/** Keywords Anthropic structured outputs reject with a 400. The answer is still checked against them in `normalize.ts`. */
const DROPPED = new Set(['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'minLength', 'maxLength', 'maxItems', 'pattern']);

/**
 * The prompt's schema as Anthropic structured outputs accept it: numerical,
 * string and array-size constraints removed (a dropped one is kept as a note in
 * the description), and `minItems` only kept when it is 0 or 1.
 */
export function anthropicSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(anthropicSchema);
  if (!isRecord(schema)) return schema;
  const out: Record<string, unknown> = {};
  const notes: string[] = [];
  for (const [key, value] of Object.entries(schema)) {
    if (DROPPED.has(key)) {
      notes.push(`${key}: ${JSON.stringify(value)}`);
      continue;
    }
    if (key === 'minItems' && value !== 0 && value !== 1) {
      notes.push(`minItems: ${JSON.stringify(value)}`);
      continue;
    }
    out[key] = key === 'properties' && isRecord(value)
      ? Object.fromEntries(Object.entries(value).map(([name, sub]) => [name, anthropicSchema(sub)]))
      : key === 'items' || key === 'anyOf' || key === 'allOf'
        ? anthropicSchema(value)
        : value;
  }
  if (notes.length) out.description = [typeof out.description === 'string' ? out.description : '', `Constraint: ${notes.join(', ')}`].filter(Boolean).join(' ');
  return out;
}

export type AnthropicRequest = { url: string; init: { method: 'POST'; headers: Record<string, string>; body: string } };

export function buildAnthropicRequest(apiKey: string, model: string, prompt: ModelPrompt): AnthropicRequest {
  return {
    url: `${ANTHROPIC_BASE_URL}/v1/messages`,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_VERSION },
      body: JSON.stringify({
        model: resolveAnthropicModel(model),
        max_tokens: prompt.maxOutputTokens + THINKING_HEADROOM_TOKENS,
        system: prompt.system,
        messages: [{ role: 'user', content: prompt.user }],
        output_config: { effort: EFFORT, format: { type: 'json_schema', schema: anthropicSchema(prompt.schema as JsonSchema) } },
      }),
    },
  };
}

/**
 * The JSON value the model wrote, out of a Messages API response.
 * Throws `blocked` when the model refused, and `bad_model_output` when there
 * is no complete JSON to read (a cut-off answer, no text, text that does not parse).
 */
export function readAnthropicResponse(json: unknown): unknown {
  if (!isRecord(json)) throw new AiError('bad_model_output', { detail: 'response is not an object' });
  if (json.type === 'error') throw new AiError('upstream_error', { detail: 'error in body' });
  const stop = typeof json.stop_reason === 'string' ? json.stop_reason : '';
  if (stop === 'refusal') throw new AiError('blocked', { detail: 'stop refusal' });
  if (stop && stop !== 'end_turn' && stop !== 'stop_sequence') throw new AiError('bad_model_output', { detail: `stop ${stop}` });

  const blocks = Array.isArray(json.content) ? json.content : [];
  const text = blocks
    // Thinking and progress-update blocks are not the answer.
    .filter((b): b is Record<string, unknown> => isRecord(b) && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text as string)
    .join('')
    .trim();
  if (!text) throw new AiError('bad_model_output', { detail: 'empty text' });
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  } catch {
    throw new AiError('bad_model_output', { detail: 'text is not JSON' });
  }
}

export type AnthropicCall = {
  apiKey: string | undefined;
  /** `ANTHROPIC_MODEL`, when set. */
  model?: string | null;
  prompt: ModelPrompt;
  fetch: FetchLike;
  timeoutMs?: number;
};

/** Asks the model and returns the parsed JSON it wrote. The value is NOT trusted yet: see `normalize.ts`. */
export async function callAnthropic(call: AnthropicCall): Promise<unknown> {
  const apiKey = (call.apiKey ?? '').trim();
  if (!apiKey) throw new AiError('ai_unavailable', { detail: 'no key' });
  const { url, init } = buildAnthropicRequest(apiKey, resolveAnthropicModel(call.model), call.prompt);

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), call.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  let res: Awaited<ReturnType<FetchLike>>;
  let json: unknown;
  try {
    res = await call.fetch(url, { ...init, signal: abort.signal });
    // 529 is Anthropic's "overloaded".
    if (!res.ok) throw res.status === 529 ? new AiError('upstream_error', { detail: 'upstream 529' }) : upstreamError(res.status);
    json = await res.json();
  } catch (error) {
    if (error instanceof AiError) throw error;
    // A timeout, a dropped connection or a body that is not JSON. The cause is not passed on: it may quote the request.
    throw new AiError('upstream_error', { detail: abort.signal.aborted ? 'timeout' : 'network' });
  } finally {
    clearTimeout(timer);
  }
  return readAnthropicResponse(json);
}
