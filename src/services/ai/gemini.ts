/**
 * The AI service backed by Gemini, through the `ai` Supabase Edge Function.
 * The Gemini key lives in that function; this file only ever holds the user's
 * own Supabase session.
 *
 * The rule: whatever goes wrong, the caller gets the local answer and never
 * an error. No session, a failed or slow call, a non-2xx, a rate limit, JSON
 * that does not parse or does not pass the schema: all of them end in
 * `fallback`, quietly.
 *
 * What the function answers is checked with the same validators the function
 * uses (supabase/functions/ai/schema.ts), and goal ids are held against the
 * app's own taxonomy, so nothing reaches a screen unchecked.
 */
import { TAXONOMY, byId } from '@/src/data/taxonomy';
import { mapGoals, nameKey, type TaxonomyLookup } from '@/supabase/functions/ai/mapping';
import { LIMITS, SLUG, cleanText, clip, validateResponse, type AiOp, type GuessInput, type ResponseFor } from '@/supabase/functions/ai/schema';

import { positiveTone } from '../content/tone';
import { createTtlCache } from './cache';
import { MAX_TIPS } from './local';
import { bandOf, type AiCopy, type AiCopyResult, type AiFeedItem, type AiGoal, type AiGoalRef, type AiGoalService, type AiGuessInput, type AiGuessResult, type AiLocale, type AiTipsResult } from './types';

/** The part of a Supabase client this needs. A real `SupabaseClient` fits; tests pass a fake. */
export type AiClient = {
  auth: {
    getSession(): Promise<{ data: { session: unknown }; error?: unknown }>;
    signInAnonymously(): Promise<{ data: { session: unknown }; error?: unknown }>;
  };
  functions: {
    invoke(name: string, options?: { body?: Record<string, unknown>; signal?: AbortSignal }): Promise<{ data: unknown; error: unknown }>;
  };
};

export type FallbackReason =
  | 'no_input'
  | 'no_session'
  | 'paused'
  | 'timeout'
  | 'invoke_error'
  | 'http_error'
  | 'rate_limited'
  | 'invalid_json'
  | 'invalid_response'
  | 'tone';

export type GeminiAiOptions = {
  client: AiClient;
  /** Answers whenever the function does not: the local service. */
  fallback: AiGoalService;
  now?: () => number;
  /** Milliseconds, per op. */
  timeouts?: Partial<Record<AiOp, number>>;
  cacheSize?: number;
  /** Told the op and the reason on every fallback. Never given what the user wrote. */
  onFallback?: (op: AiOp, reason: FallbackReason) => void;
};

export const AI_FUNCTION = 'ai';

export const DEFAULT_TIMEOUTS: Record<AiOp, number> = { guessGoals: 6000, writeFeedText: 8000, generateTips: 8000 };

/** How long a model's answer is reused. Memory only. */
export const AI_TTL_MS: Record<AiOp, number> = { guessGoals: 30 * 60_000, writeFeedText: 6 * 3_600_000, generateTips: 6 * 3_600_000 };
/** A local stand-in is kept just long enough not to ask again on every tap. Errors themselves are never kept. */
export const FALLBACK_TTL_MS = 30_000;
/** After a failed anonymous sign-in, how long before it is tried again. */
export const AUTH_RETRY_MS = 5 * 60_000;
/** After a timeout or a network failure: do not make the next few drops wait for nothing. */
const NETWORK_PAUSE_MS = 30_000;
/** After a 503 (no key set, or the model is busy) or a 401. */
const UNAVAILABLE_PAUSE_MS = 60_000;
const MAX_PAUSE_MS = 3_600_000;

class Fallback extends Error {
  constructor(
    readonly reason: FallbackReason,
    /** Skip the function for this long: asking again would only fail again. */
    readonly pauseMs = 0,
  ) {
    super(reason);
  }
}

type Entry = { value: unknown; ai: boolean };

const localeOf = (locale?: AiLocale): AiLocale => (locale === 'es' ? 'es' : 'en');

let appTaxonomy: TaxonomyLookup | null = null;

/** The app's own taxonomy, by id and by name in both languages. Built on first use. */
function taxonomy(): TaxonomyLookup {
  if (appTaxonomy) return appTaxonomy;
  const names = new Map<string, string>();
  for (const g of TAXONOMY) for (const name of [g.name, g.nameEs]) if (!names.has(nameKey(name))) names.set(nameKey(name), g.id);
  return (appTaxonomy = { has: (id) => !!byId(id), idForName: (name) => names.get(nameKey(name)) });
}

/* ---------------- what is sent: cleaned, and clipped to the function's limits ---------------- */

const some = (text: string | undefined, max: number) => (text && cleanText(text) ? clip(text, max) : undefined);

function guessBody(input: AiGuessInput): GuessInput | null {
  switch (input.kind) {
    case 'link': {
      const url = cleanText(input.url);
      if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url) || url.length > LIMITS.url) return null;
      const body: GuessInput = { kind: 'link', url };
      const title = some(input.title, LIMITS.title);
      const description = some(input.description, LIMITS.description);
      const author = some(input.author, LIMITS.author);
      const handle = some(input.handle, LIMITS.handle);
      if (title) body.title = title;
      if (description) body.description = description;
      if (author) body.author = author;
      if (handle) body.handle = handle;
      return body;
    }
    case 'text': {
      const text = some(input.text, LIMITS.text);
      return text ? { kind: 'text', text } : null;
    }
    case 'voice': {
      const transcript = some(input.transcript, LIMITS.text);
      return transcript ? { kind: 'voice', transcript } : null;
    }
    case 'photo': {
      const caption = some(input.caption, LIMITS.text);
      return caption ? { kind: 'photo', caption } : null;
    }
  }
}

function goalBody(goal: AiGoalRef): { id?: string; name: string } | null {
  const name = some(goal.name, LIMITS.goalName);
  if (!name) return null;
  return goal.id && goal.id.length <= LIMITS.goalId && SLUG.test(goal.id) ? { id: goal.id, name } : { name };
}

function itemBody(item: AiFeedItem): { type: string; title: string; body?: string } | null {
  const title = some(item.title, LIMITS.itemTitle);
  if (!title || !/^[a-z]+$/.test(item.type) || item.type.length > LIMITS.itemType) return null;
  const body = some(item.body, LIMITS.itemBody);
  return body ? { type: item.type, title, body } : { type: item.type, title };
}

const tipCount = (n: number) => Math.max(1, Math.min(MAX_TIPS, Math.floor(n) || 1));

/* ---------------- cache keys: the op, the locale and the input, case and spacing folded ---------------- */

const fold = (text: string | undefined) => (text ?? '').toLowerCase();

function guessKey(locale: AiLocale, body: GuessInput): string {
  const parts =
    body.kind === 'link' ? [body.url, fold(body.title), fold(body.description), fold(body.author), fold(body.handle)]
    : body.kind === 'text' ? [fold(body.text)]
    : body.kind === 'voice' ? [fold(body.transcript)]
    : [fold(body.caption)];
  return ['guessGoals', locale, body.kind, ...parts].join('\u0001');
}

const goalKey = (goal: { id?: string; name: string }) => goal.id ?? fold(goal.name);

const feedTextKey = (locale: AiLocale, goal: { id?: string; name: string }, item: { type: string; title: string; body?: string }) =>
  ['writeFeedText', locale, goalKey(goal), item.type, fold(item.title), fold(item.body)].join('\u0001');

const tipsKey = (locale: AiLocale, goal: { id?: string; name: string }, n: number) => ['generateTips', locale, goalKey(goal), n].join('\u0001');

/* ---------------- the service ---------------- */

/** What a failed `functions.invoke` means. A `FunctionsHttpError` carries the Response as `context`. */
function failure(error: unknown): Fallback {
  const context = (error as { context?: { status?: unknown; headers?: { get?(name: string): string | null } } } | null)?.context;
  const status = typeof context?.status === 'number' ? context.status : undefined;
  // No status: the request never got an answer (offline, DNS, CORS, aborted).
  if (status === undefined) return new Fallback('invoke_error', NETWORK_PAUSE_MS);
  if (status === 429) {
    let seconds = 60;
    try {
      const header = Number(context?.headers?.get?.('Retry-After'));
      if (Number.isFinite(header) && header > 0) seconds = header;
    } catch {
      // A header that cannot be read: wait the default minute.
    }
    return new Fallback('rate_limited', Math.min(seconds * 1000, MAX_PAUSE_MS));
  }
  if (status === 503 || status === 401) return new Fallback('http_error', UNAVAILABLE_PAUSE_MS);
  return new Fallback('http_error');
}

/** The app's own tone guard, on top of the function's: text it would block is not shown. */
function kind(copy: AiCopy): AiCopy {
  const title = positiveTone(copy.title);
  const body = positiveTone(copy.body);
  if (title.blocked || body.blocked) throw new Fallback('tone');
  return { title: title.text, body: body.text };
}

export function createGeminiAiService(opts: GeminiAiOptions): AiGoalService {
  const { client, fallback } = opts;
  const now = opts.now ?? Date.now;
  const cache = createTtlCache<Entry>({ max: opts.cacheSize ?? 200, now });
  const inflight = new Map<string, Promise<unknown>>();
  let pausedUntil = 0;
  let authFailedAt = Number.NEGATIVE_INFINITY;
  let signingIn: Promise<boolean> | null = null;

  async function signIn(): Promise<boolean> {
    try {
      const res = await client.auth.signInAnonymously();
      if (!res.error && res.data?.session) return true;
    } catch {
      // Counted as a failure below.
    }
    authFailedAt = now();
    return false;
  }

  /** A session, or one anonymous sign-in. A failure is remembered, so it is not tried on every call. */
  async function signedIn(): Promise<boolean> {
    const { data } = await client.auth.getSession();
    if (data?.session) return true;
    if (now() - authFailedAt < AUTH_RETRY_MS) return false;
    if (!signingIn) {
      const attempt = signIn();
      signingIn = attempt;
      void attempt.finally(() => {
        if (signingIn === attempt) signingIn = null;
      });
    }
    return signingIn;
  }

  /** One call to the function, with a deadline. Resolves with a validated response or rejects with a `Fallback`. */
  async function invoke<O extends AiOp>(op: O, body: Record<string, unknown>): Promise<ResponseFor<O>> {
    if (now() < pausedUntil) throw new Fallback('paused');
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new Fallback('timeout', NETWORK_PAUSE_MS));
      }, opts.timeouts?.[op] ?? DEFAULT_TIMEOUTS[op]);
    });
    const work = (async () => {
      if (!(await signedIn().catch(() => false))) throw new Fallback('no_session');
      let res: { data: unknown; error: unknown };
      try {
        res = await client.functions.invoke(AI_FUNCTION, { body, signal: abort.signal });
      } catch {
        throw new Fallback('invoke_error', NETWORK_PAUSE_MS);
      }
      if (res.error) throw failure(res.error);
      let data = res.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          throw new Fallback('invalid_json');
        }
      }
      const checked = validateResponse(op, data);
      if (!checked.ok) throw new Fallback('invalid_response');
      return checked.value;
    })();
    // If the deadline wins, the late answer (or error) of `work` has nobody waiting for it.
    work.catch(() => undefined);
    try {
      return await Promise.race([work, deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Cache, then one shared call per key, then the local answer if the call does not work out. */
  function through<T>(op: AiOp, key: string, remote: () => Promise<T>, local: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (hit) return Promise.resolve(hit.value as T);
    const flying = inflight.get(key);
    if (flying) return flying as Promise<T>;
    const run = (async () => {
      try {
        const value = await remote();
        cache.set(key, { value, ai: true }, AI_TTL_MS[op]);
        return value;
      } catch (error) {
        const known = error instanceof Fallback ? error : new Fallback('invoke_error');
        if (known.pauseMs) pausedUntil = Math.max(pausedUntil, now() + known.pauseMs);
        opts.onFallback?.(op, known.reason);
        const value = await local();
        cache.set(key, { value, ai: false }, FALLBACK_TTL_MS);
        return value;
      }
    })();
    inflight.set(key, run);
    const done = () => {
      if (inflight.get(key) === run) inflight.delete(key);
    };
    run.then(done, done);
    return run;
  }

  const held = <T>(key: string | null): T | undefined => {
    const entry = key ? cache.get(key) : undefined;
    return entry?.ai ? (entry.value as T) : undefined;
  };

  return {
    guessGoals(input) {
      const locale = localeOf(input.locale);
      const body = guessBody(input);
      const local = () => fallback.guessGoals(input);
      if (!body) {
        opts.onFallback?.('guessGoals', 'no_input');
        return local();
      }
      return through<AiGuessResult>(
        'guessGoals',
        guessKey(locale, body),
        async () => {
          const res = await invoke('guessGoals', { op: 'guessGoals', locale, input: body });
          // Held against the taxonomy this build ships: an id it does not have is never passed on as an id.
          const goals: AiGoal[] = mapGoals(res.goals.map((g) => (g.kind === 'taxonomy' ? { ...g, label: '' } : { ...g, goalId: '' })), taxonomy());
          const note = goals[0]?.reason;
          return { goals, source: 'ai', band: bandOf(goals), ...(note ? { note } : null) };
        },
        local,
      );
    },

    writeFeedText(goal, item, locale) {
      const lang = localeOf(locale);
      const goalRef = goalBody(goal);
      const itemRef = itemBody(item);
      const local = () => fallback.writeFeedText(goal, item, lang);
      if (!goalRef || !itemRef) {
        opts.onFallback?.('writeFeedText', 'no_input');
        return local();
      }
      return through<AiCopyResult>(
        'writeFeedText',
        feedTextKey(lang, goalRef, itemRef),
        async () => {
          const res = await invoke('writeFeedText', { op: 'writeFeedText', locale: lang, goal: goalRef, item: itemRef });
          return { ...kind({ title: res.title, body: res.body }), source: 'ai' };
        },
        local,
      );
    },

    generateTips(goal, n, locale) {
      const lang = localeOf(locale);
      const count = tipCount(n);
      const goalRef = goalBody(goal);
      const local = () => fallback.generateTips(goal, count, lang);
      if (!goalRef) {
        opts.onFallback?.('generateTips', 'no_input');
        return local();
      }
      return through<AiTipsResult>(
        'generateTips',
        tipsKey(lang, goalRef, count),
        async () => {
          const res = await invoke('generateTips', { op: 'generateTips', locale: lang, goal: goalRef, n: count });
          if (res.tips.length !== count) throw new Fallback('invalid_response');
          return { tips: res.tips.map(kind), source: 'ai' };
        },
        local,
      );
    },

    peek: {
      tips(goal, n, locale) {
        const goalRef = goalBody(goal);
        return held<AiTipsResult>(goalRef ? tipsKey(localeOf(locale), goalRef, tipCount(n)) : null)?.tips;
      },
      feedText(goal, item, locale) {
        const goalRef = goalBody(goal);
        const itemRef = itemBody(item);
        const copy = held<AiCopyResult>(goalRef && itemRef ? feedTextKey(localeOf(locale), goalRef, itemRef) : null);
        return copy ? { title: copy.title, body: copy.body } : undefined;
      },
    },
  };
}
