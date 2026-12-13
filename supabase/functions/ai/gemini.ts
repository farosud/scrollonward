/**
 * Everything that knows the Gemini wire format lives here, and nowhere else:
 * the URL, the header, the request body and how an answer is read. To move to
 * the newer Interactions API, rewrite this file; its callers only see
 * `callGemini(prompt) -> parsed JSON`.
 *
 * Classic REST endpoint (documented by Google as legacy but fully supported):
 *   POST {GEMINI_BASE_URL}/models/{model}:generateContent
 *   header x-goog-api-key
 *
 * `fetch` is injected, so tests never touch the network. The key is sent in
 * the header only: never in the URL, an error or a log line.
 */
import { AiError, upstreamError } from './errors.ts';
import { isRecord, type ModelPrompt } from './schema.ts';

/**
 * The pinned model: Google's stable "Gemini 3.8 Flash" model code, checked
 * against ai.google.dev/gemini-api/docs/models on 2026-12-13. To change it,
 * edit this constant, or set the optional `GEMINI_MODEL` function secret.
 */
export const DEFAULT_MODEL = 'gemini-3.8-flash';

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Gemini 3.8 Flash takes "low", "medium" or "high". "minimal" is NOT supported
 * by this model and the API answers it with an error, so it is never sent.
 * These are short tasks: low.
 */
export const THINKING_LEVEL = 'low';

export const DEFAULT_TIMEOUT_MS = 7000;

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const MODEL_ID = /^[a-z0-9][a-z0-9.-]{0,63}$/;

/** The override when it looks like a model code, the pinned model otherwise: a typo cannot reshape the URL. */
export function resolveModel(override?: string | null): string {
  const id = (override ?? '').trim();
  return MODEL_ID.test(id) ? id : DEFAULT_MODEL;
}

export type GeminiRequest = { url: string; init: { method: 'POST'; headers: Record<string, string>; body: string } };

export function buildGeminiRequest(apiKey: string, model: string, prompt: ModelPrompt): GeminiRequest {
  return {
    url: `${GEMINI_BASE_URL}/models/${resolveModel(model)}:generateContent`,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: prompt.schema,
          temperature: prompt.temperature,
          maxOutputTokens: prompt.maxOutputTokens,
          thinkingConfig: { thinkingLevel: THINKING_LEVEL },
        },
      }),
    },
  };
}

/** Finish reasons that mean the model, or the filter behind it, would not answer. */
const REFUSED = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'LANGUAGE', 'IMAGE_SAFETY']);

/**
 * The JSON value the model wrote, out of a generateContent response.
 * Throws `blocked` when the prompt or the answer was stopped for safety, and
 * `bad_model_output` when there is no complete JSON to read (no candidate, a
 * cut-off answer, empty text, text that does not parse).
 */
export function readGeminiResponse(json: unknown): unknown {
  if (!isRecord(json)) throw new AiError('bad_model_output', { detail: 'response is not an object' });
  const feedback = json.promptFeedback;
  if (isRecord(feedback) && typeof feedback.blockReason === 'string' && feedback.blockReason) {
    throw new AiError('blocked', { detail: `prompt ${feedback.blockReason}` });
  }
  const candidate = Array.isArray(json.candidates) ? json.candidates[0] : undefined;
  if (!isRecord(candidate)) throw new AiError('bad_model_output', { detail: 'no candidate' });
  const finish = typeof candidate.finishReason === 'string' ? candidate.finishReason : '';
  if (REFUSED.has(finish)) throw new AiError('blocked', { detail: `finish ${finish}` });
  if (finish && finish !== 'STOP') throw new AiError('bad_model_output', { detail: `finish ${finish}` });

  const parts = isRecord(candidate.content) && Array.isArray(candidate.content.parts) ? candidate.content.parts : [];
  const text = parts
    // Thought summaries are not the answer.
    .filter((p): p is Record<string, unknown> => isRecord(p) && p.thought !== true && typeof p.text === 'string')
    .map((p) => p.text as string)
    .join('')
    .trim();
  if (!text) throw new AiError('bad_model_output', { detail: 'empty text' });
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  } catch {
    throw new AiError('bad_model_output', { detail: 'text is not JSON' });
  }
}

export type GeminiCall = {
  apiKey: string | undefined;
  /** `GEMINI_MODEL`, when set. */
  model?: string | null;
  prompt: ModelPrompt;
  fetch: FetchLike;
  timeoutMs?: number;
};

/** Asks the model and returns the parsed JSON it wrote. The value is NOT trusted yet: see `normalize.ts`. */
export async function callGemini(call: GeminiCall): Promise<unknown> {
  const apiKey = (call.apiKey ?? '').trim();
  if (!apiKey) throw new AiError('ai_unavailable', { detail: 'no key' });
  const { url, init } = buildGeminiRequest(apiKey, resolveModel(call.model), call.prompt);

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), call.timeoutMs ?? DEFAULT_TIMEOUT_MS);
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
  return readGeminiResponse(json);
}
