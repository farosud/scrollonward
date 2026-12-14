/**
 * The request pipeline, with everything from the outside world passed in
 * (secrets, the auth check, the rate-limit call, fetch, the clock). No Deno
 * here: `index.ts` supplies the real things, tests supply fakes.
 *
 * In order: CORS, method, signed-in user, key present, size, JSON, shape,
 * rate limit, model, and the model's answer checked again before it leaves.
 */
import { AiError, toHttp, type AiErrorCode } from './errors.ts';
import { callGemini, resolveModel, type FetchLike } from './gemini.ts';
import { callAnthropic } from './anthropic.ts';
import { lookupOf, type TaxonomyLookup } from './mapping.ts';
import { callOpenRouter } from './openrouter.ts';
import { selectProvider, type AiEnv } from './provider.ts';
import { parseModelOutput } from './normalize.ts';
import { buildPrompt, type PromptGoal } from './prompts.ts';
import { RATE_LIMITS, readHit, type Decision, type MemoryLimiter, type OpLimits } from './ratelimit.ts';
import { LIMITS, validateRequest, type AiOp, type AiRequest, type AiResponse } from './schema.ts';

/** The part of a `Request` the handler reads. A real `Request` fits. */
export type HttpIn = { method: string; headers: { get(name: string): string | null }; text(): Promise<string> };

/** `body` is null for an answer without one (the CORS preflight). */
export type HttpOut = { status: number; headers: Record<string, string>; body: string | null };

export type LogLine = { op?: AiOp; status: number; error?: AiErrorCode; detail?: string; ms: number; limiter?: 'db' | 'memory' };

export type HandlerDeps = {
  /** Read on every request, so a secret set after a cold start is picked up. */
  env(): AiEnv;
  /** The signed-in user's id for a bearer token, or null. */
  getUser(token: string): Promise<string | null>;
  /** Calls `ai_hit`. Resolves with what it returned; rejects when the call itself fails. */
  hit(userId: string, op: AiOp, limits: OpLimits): Promise<unknown>;
  memory: MemoryLimiter;
  fetch: FetchLike;
  now(): number;
  taxonomy: readonly PromptGoal[];
  /** Never given user text or a key: op, status and timing only. */
  log?(line: LogLine): void;
  limits?: Record<AiOp, OpLimits>;
};

export const CORS_HEADERS: Record<string, string> = {
  // The web build calls from its own origin. The function is guarded by the user's JWT, not by the origin.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const JSON_HEADERS = { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

function bearer(header: string | null): string {
  const match = /^Bearer\s+(\S+)$/i.exec((header ?? '').trim());
  return match ? match[1] : '';
}

/** UTF-8 size without a TextEncoder, so this runs the same everywhere. */
export function byteLength(text: string): number {
  let bytes = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export function createAiHandler(deps: HandlerDeps): (req: HttpIn) => Promise<HttpOut> {
  const lookup: TaxonomyLookup = lookupOf(deps.taxonomy);
  const limits = deps.limits ?? RATE_LIMITS;

  /** Counts the call. The database decides; when it cannot be asked, this isolate's own count does. */
  async function allow(userId: string, op: AiOp): Promise<{ decision: Decision; limiter: 'db' | 'memory' }> {
    try {
      const decision = readHit(await deps.hit(userId, op, limits[op]));
      if (decision) return { decision, limiter: 'db' };
    } catch {
      // Falls through to the safety net: a database hiccup must not take the feature down, or open it up.
    }
    return { decision: deps.memory.hit(userId, op, limits[op], deps.now()), limiter: 'memory' };
  }

  async function run(req: HttpIn, note: (line: Partial<LogLine>) => void): Promise<AiResponse> {
    if (req.method !== 'POST') throw new AiError('method_not_allowed');

    const token = bearer(req.headers.get('authorization'));
    const userId = token ? await deps.getUser(token).catch(() => null) : null;
    if (!userId) throw new AiError('unauthorized');

    const choice = selectProvider(deps.env());
    if (!choice.provider || choice.provider === 'local') throw new AiError('ai_unavailable', { detail: choice.reason });
    const apiKey = choice.apiKey;
    if (!apiKey) throw new AiError('ai_unavailable', { detail: `no key for ${choice.provider}` });

    const declared = Number(req.headers.get('content-length') ?? '0');
    if (declared > LIMITS.bodyBytes) throw new AiError('payload_too_large');
    const text = await req.text();
    if (byteLength(text) > LIMITS.bodyBytes) throw new AiError('payload_too_large');

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new AiError('bad_request', { detail: 'the body is not JSON' });
    }
    const checked = validateRequest(body);
    if (!checked.ok) throw new AiError('bad_request', { detail: checked.error });
    const request: AiRequest = checked.value;
    note({ op: request.op });

    const { decision, limiter } = await allow(userId, request.op);
    note({ limiter });
    if (!decision.allowed) throw new AiError('rate_limited', { retryAfter: decision.retryAfter, detail: decision.scope });

    let raw: unknown;
    try {
      const prompt = buildPrompt(request, deps.taxonomy);
      raw =
        choice.provider === 'openrouter'
          ? await callOpenRouter({ apiKey, model: choice.model, prompt, fetch: deps.fetch })
          : choice.provider === 'anthropic'
            ? await callAnthropic({ apiKey, model: choice.model, prompt, fetch: deps.fetch })
            : await callGemini({ apiKey, model: resolveModel(choice.model), prompt, fetch: deps.fetch });
    } catch (error) {
      // Something unsafe in a drop is not an error to the person: there is simply no goal in it.
      if (request.op === 'guessGoals' && error instanceof AiError && error.code === 'blocked') return { op: 'guessGoals', goals: [] };
      throw error;
    }
    const parsed = parseModelOutput(request, raw, lookup);
    if (!parsed.ok) throw new AiError(parsed.error, { detail: parsed.detail });
    return parsed.value;
  }

  return async function handle(req) {
    if (req.method === 'OPTIONS') return { status: 204, headers: { ...CORS_HEADERS }, body: null };
    const started = deps.now();
    const line: Partial<LogLine> = {};
    const note = (more: Partial<LogLine>) => void Object.assign(line, more);
    try {
      const value = await run(req, note);
      deps.log?.({ ...line, status: 200, ms: deps.now() - started });
      return { status: 200, headers: { ...JSON_HEADERS }, body: JSON.stringify(value) };
    } catch (error) {
      const http = toHttp(error);
      const detail = error instanceof AiError ? error.message : 'unexpected';
      deps.log?.({ ...line, status: http.status, error: http.body.error, detail, ms: deps.now() - started });
      return { status: http.status, headers: { ...JSON_HEADERS, ...http.headers }, body: JSON.stringify(http.body) };
    }
  };
}
