/**
 * The request pipeline, with everything from the outside world passed in
 * (secrets, auth, storage, the rate-limit call, fetch, the clock). No Deno here:
 * `index.ts` supplies the real things, tests supply fakes.
 *
 * In order: CORS, method, signed-in user, provider and key present, size, JSON,
 * shape (photo paths inside the caller's folder), rate limit, the photos read
 * and checked, one picture per goal, results stored and signed.
 */
import { EXTENSION, sniffImage } from './bytes.ts';
import { ProviderError, type FetchLike, type Photo } from './common.ts';
import { SelfieFnError, toHttp, type SelfieErrorCode } from './errors.ts';
import { buildPrompt } from './prompts.ts';
import { createProvider, type ImageProvider } from './provider.ts';
import { RATE_LIMITS, readHit, type Decision, type Limits, type MemoryLimiter } from './ratelimit.ts';
import { LIMITS, validateRequest, type SelfieGoal, type SelfieResponse, type SelfieResultRow } from './schema.ts';

export type HttpIn = { method: string; headers: { get(name: string): string | null }; text(): Promise<string> };
export type HttpOut = { status: number; headers: Record<string, string>; body: string | null };

/** The private `selfies` bucket, as the function (service role) sees it. */
export interface PhotoStorage {
  /** Null when there is no such file. */
  download(path: string): Promise<Uint8Array | null>;
  upload(path: string, bytes: Uint8Array, mime: string): Promise<void>;
  /** A link that works for `seconds`, or null. */
  signUrl(path: string, seconds: number): Promise<string | null>;
}

export type LogLine = { status: number; error?: SelfieErrorCode; detail?: string; ms: number; limiter?: 'db' | 'memory'; provider?: string; images?: number; failed?: number };

export type HandlerDeps = {
  /** Read on every request, so a secret set after a cold start is picked up. */
  env(): { IMAGE_PROVIDER?: string; IMAGE_API_KEY?: string; IMAGE_MODEL?: string; OPENROUTER_API_KEY?: string };
  getUser(token: string): Promise<string | null>;
  /** Calls `selfie_hit`. Resolves with what it returned; rejects when the call itself fails. */
  hit(userId: string, cost: number, limits: Limits): Promise<unknown>;
  memory: MemoryLimiter;
  storage: PhotoStorage;
  fetch: FetchLike;
  sleep(ms: number): Promise<void>;
  now(): number;
  /** Never given user text, photos or a key. */
  log?(line: LogLine): void;
  limits?: Limits;
};

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const JSON_HEADERS = { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

/** How long the link to a result works. The app shows it right away; the file stays in the bucket. */
export const SIGNED_URL_SECONDS = 3600;

function bearer(header: string | null): string {
  const match = /^Bearer\s+(\S+)$/i.exec((header ?? '').trim());
  return match ? match[1] : '';
}

export function byteLength(text: string): number {
  let bytes = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

function toFnError(error: unknown): SelfieFnError {
  if (error instanceof SelfieFnError) return error;
  if (error instanceof ProviderError) {
    if (error.kind === 'refused') return new SelfieFnError('moderation', { detail: error.message });
    if (error.kind === 'unavailable') return new SelfieFnError('image_unavailable', { detail: error.message });
    return new SelfieFnError('upstream_error', { detail: error.message });
  }
  return new SelfieFnError('internal');
}

export function createSelfieHandler(deps: HandlerDeps): (req: HttpIn) => Promise<HttpOut> {
  const limits = deps.limits ?? RATE_LIMITS;

  async function allow(userId: string, cost: number): Promise<{ decision: Decision; limiter: 'db' | 'memory' }> {
    try {
      const decision = readHit(await deps.hit(userId, cost, limits));
      if (decision) return { decision, limiter: 'db' };
    } catch {
      // Falls through to the safety net: a database hiccup must neither block everyone nor leave the provider open to a loop.
    }
    return { decision: deps.memory.hit(userId, cost, limits, deps.now()), limiter: 'memory' };
  }

  async function readPhotos(userId: string, paths: string[]): Promise<Photo[]> {
    const photos: Photo[] = [];
    for (const path of paths) {
      const bytes = await deps.storage.download(path);
      if (!bytes) throw new SelfieFnError('photos_missing');
      if (bytes.length > LIMITS.photoBytes) throw new SelfieFnError('photos_unreadable', { detail: 'too big' });
      const mime = sniffImage(bytes);
      if (!mime) throw new SelfieFnError('photos_unreadable', { detail: 'not an image' });
      photos.push({ mime, bytes });
    }
    return photos;
  }

  async function makeOne(userId: string, provider: ImageProvider, key: string, model: string, goal: SelfieGoal, photos: Photo[], attempt: number): Promise<SelfieResultRow> {
    const image = await provider.generate({ prompt: buildPrompt(goal, attempt), photos, model, apiKey: key, fetch: deps.fetch, sleep: deps.sleep });
    const path = `${userId}/results/${goal.id}-${deps.now()}.${EXTENSION[image.mime]}`;
    await deps.storage.upload(path, image.bytes, image.mime);
    const url = await deps.storage.signUrl(path, SIGNED_URL_SECONDS);
    if (!url) throw new SelfieFnError('internal', { detail: 'could not sign' });
    return { goalId: goal.id, path, url };
  }

  async function run(req: HttpIn, note: (line: Partial<LogLine>) => void): Promise<SelfieResponse> {
    if (req.method !== 'POST') throw new SelfieFnError('method_not_allowed');

    const token = bearer(req.headers.get('authorization'));
    const userId = token ? await deps.getUser(token).catch(() => null) : null;
    if (!userId) throw new SelfieFnError('unauthorized');

    const env = deps.env();
    const provider = createProvider(env.IMAGE_PROVIDER);
    // OpenRouter may share the key the `ai` function uses: OPENROUTER_API_KEY stands in when IMAGE_API_KEY is not set.
    const apiKey = (env.IMAGE_API_KEY ?? '').trim() || (provider?.id === 'openrouter' ? (env.OPENROUTER_API_KEY ?? '').trim() : '');
    if (!provider) throw new SelfieFnError('image_unavailable', { detail: 'IMAGE_PROVIDER is not set to a known provider' });
    if (!apiKey) throw new SelfieFnError('image_unavailable', { detail: 'IMAGE_API_KEY is not set' });
    note({ provider: provider.id });
    const model = (env.IMAGE_MODEL ?? '').trim() || provider.defaultModel;

    const declared = Number(req.headers.get('content-length') ?? '0');
    if (declared > LIMITS.bodyBytes) throw new SelfieFnError('payload_too_large');
    const text = await req.text();
    if (byteLength(text) > LIMITS.bodyBytes) throw new SelfieFnError('payload_too_large');

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new SelfieFnError('bad_request', { detail: 'the body is not JSON' });
    }
    const checked = validateRequest(body, userId);
    if (!checked.ok) throw new SelfieFnError('bad_request', { detail: checked.error });
    const request = checked.value;

    const { decision, limiter } = await allow(userId, request.goals.length);
    note({ limiter });
    if (!decision.allowed) throw new SelfieFnError('rate_limited', { retryAfter: decision.retryAfter, detail: decision.scope });

    const photos = await readPhotos(userId, request.photos);

    const settled = await Promise.allSettled(request.goals.map((goal) => makeOne(userId, provider, apiKey, model, goal, photos, request.attempt)));
    const results = settled.flatMap((s) => (s.status === 'fulfilled' ? [s.value] : []));
    note({ images: results.length, failed: settled.length - results.length });
    if (results.length === 0) {
      const first = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected');
      throw toFnError(first?.reason);
    }
    return { results, generatedAt: new Date(deps.now()).toISOString() };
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
      const known = toFnError(error);
      const http = toHttp(known);
      deps.log?.({ ...line, status: http.status, error: http.body.error, detail: known.message, ms: deps.now() - started });
      return { status: http.status, headers: { ...JSON_HEADERS, ...http.headers }, body: JSON.stringify(http.body) };
    }
  };
}
