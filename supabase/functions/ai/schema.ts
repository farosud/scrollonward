/**
 * The contract of the `ai` Edge Function: ops, limits, request and response
 * shapes, hand-written validators and the JSON schemas the model is held to.
 *
 * Pure TypeScript: no Deno globals and no imports from outside this folder, so
 * the app and jest (Node) use the very same validators as the deployed function.
 */

export const AI_OPS = ['guessGoals', 'writeFeedText', 'generateTips'] as const;
export type AiOp = (typeof AI_OPS)[number];

export type AiLocale = 'en' | 'es';

/** Sizes, in characters unless said otherwise. The client clips to these before it sends. */
export const LIMITS = {
  /** The whole request body, in bytes. */
  bodyBytes: 8000,
  url: 500,
  title: 200,
  description: 500,
  author: 80,
  handle: 60,
  /** Free text, a voice transcript or a photo caption. */
  text: 600,
  goalId: 64,
  goalName: 80,
  itemType: 16,
  itemTitle: 120,
  itemBody: 300,
  maxGoals: 3,
  /** A custom goal's name. */
  label: 40,
  reason: 140,
  copyTitle: 60,
  copyBody: 180,
  tipTitle: 60,
  tipBody: 180,
  minTips: 1,
  maxTips: 6,
} as const;

export type GuessInput =
  | { kind: 'link'; url: string; title?: string; description?: string; author?: string; handle?: string }
  | { kind: 'text'; text: string }
  | { kind: 'voice'; transcript: string }
  | { kind: 'photo'; caption: string };

/** A goal as the caller knows it: a taxonomy id when there is one, and always a name. */
export type GoalRef = { id?: string; name: string };

/** The feed item the copy is for: its kind and the words it has today. */
export type ItemRef = { type: string; title: string; body?: string };

export type AiRequest =
  | { op: 'guessGoals'; locale: AiLocale; input: GuessInput }
  | { op: 'writeFeedText'; locale: AiLocale; goal: GoalRef; item: ItemRef }
  | { op: 'generateTips'; locale: AiLocale; goal: GoalRef; n: number };

export type GoalOut =
  | { kind: 'taxonomy'; goalId: string; confidence: number; reason: string }
  | { kind: 'custom'; label: string; confidence: number; reason: string };

export type Copy = { title: string; body: string };

export type GuessGoalsResponse = { op: 'guessGoals'; goals: GoalOut[] };
export type WriteFeedTextResponse = { op: 'writeFeedText'; title: string; body: string };
export type GenerateTipsResponse = { op: 'generateTips'; tips: Copy[] };
export type AiResponse = GuessGoalsResponse | WriteFeedTextResponse | GenerateTipsResponse;

export type ResponseFor<O extends AiOp> = Extract<AiResponse, { op: O }>;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export type JsonSchema = { [key: string]: unknown };

/** What the model is asked, whatever the wire format: `gemini.ts` turns it into a request. */
export type ModelPrompt = {
  system: string;
  user: string;
  schema: JsonSchema;
  temperature: number;
  maxOutputTokens: number;
};

/* ---------------- helpers ---------------- */

class Invalid extends Error {}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Control and invisible direction characters: never part of a title, and a way to hide text from a reader. */
function isHidden(code: number): boolean {
  return code < 32 || code === 127 || (code >= 0x200b && code <= 0x200f) || (code >= 0x2028 && code <= 0x202e) || code === 0xfeff;
}

/** Trimmed, on one line, without control characters. */
export function cleanText(value: string): string {
  let out = '';
  for (const ch of value) out += isHidden(ch.codePointAt(0) ?? 0) ? ' ' : ch;
  return out.replace(/\s+/g, ' ').trim();
}

/** Cuts at a word where it can, and says so with an ellipsis. */
export function clip(value: string, max: number): string {
  const text = cleanText(value);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const HAS_LINK = /(?:https?:\/\/|www\.)\S/i;

/** A string field of a request: cleaned, and refused when it is missing or too long. */
function field(src: Record<string, unknown>, key: string, max: number, required: true): string;
function field(src: Record<string, unknown>, key: string, max: number, required?: false): string | undefined;
function field(src: Record<string, unknown>, key: string, max: number, required = false): string | undefined {
  const raw = src[key];
  if (raw === undefined || raw === null) {
    if (required) throw new Invalid(`${key} is required`);
    return undefined;
  }
  if (typeof raw !== 'string') throw new Invalid(`${key} must be a string`);
  // Checked before cleaning, so a megabyte of spaces is refused, not processed.
  if (raw.length > max * 4) throw new Invalid(`${key} is too long`);
  const text = cleanText(raw);
  if (text.length > max) throw new Invalid(`${key} is too long`);
  if (!text) {
    if (required) throw new Invalid(`${key} is empty`);
    return undefined;
  }
  return text;
}

function optional<T extends object>(pairs: [string, string | undefined][]): T {
  const out: Record<string, string> = {};
  for (const [key, value] of pairs) if (value !== undefined) out[key] = value;
  return out as T;
}

/* ---------------- requests ---------------- */

function readInput(raw: unknown): GuessInput {
  if (!isRecord(raw)) throw new Invalid('input must be an object');
  switch (raw.kind) {
    case 'link': {
      const url = field(raw, 'url', LIMITS.url, true);
      if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) throw new Invalid('url must be an http(s) URL');
      return {
        kind: 'link',
        url,
        ...optional<{ title?: string; description?: string; author?: string; handle?: string }>([
          ['title', field(raw, 'title', LIMITS.title)],
          ['description', field(raw, 'description', LIMITS.description)],
          ['author', field(raw, 'author', LIMITS.author)],
          ['handle', field(raw, 'handle', LIMITS.handle)],
        ]),
      };
    }
    case 'text':
      return { kind: 'text', text: field(raw, 'text', LIMITS.text, true) };
    case 'voice':
      return { kind: 'voice', transcript: field(raw, 'transcript', LIMITS.text, true) };
    case 'photo':
      return { kind: 'photo', caption: field(raw, 'caption', LIMITS.text, true) };
    default:
      throw new Invalid('input.kind must be link, text, voice or photo');
  }
}

function readGoal(raw: unknown): GoalRef {
  if (!isRecord(raw)) throw new Invalid('goal must be an object');
  const name = field(raw, 'name', LIMITS.goalName, true);
  const id = field(raw, 'id', LIMITS.goalId);
  if (id !== undefined && !SLUG.test(id)) throw new Invalid('goal.id must be a slug');
  return id === undefined ? { name } : { id, name };
}

function readItem(raw: unknown): ItemRef {
  if (!isRecord(raw)) throw new Invalid('item must be an object');
  const type = field(raw, 'type', LIMITS.itemType, true);
  if (!/^[a-z]+$/.test(type)) throw new Invalid('item.type must be a card kind');
  const title = field(raw, 'title', LIMITS.itemTitle, true);
  const body = field(raw, 'body', LIMITS.itemBody);
  return body === undefined ? { type, title } : { type, title, body };
}

/**
 * Checks a request body and returns it cleaned: text trimmed and on one line,
 * unknown fields left behind. Anything that is not one of the three ops, is
 * missing a field or is over a limit is refused.
 */
export function validateRequest(body: unknown): Result<AiRequest> {
  try {
    if (!isRecord(body)) throw new Invalid('the body must be a JSON object');
    const op = body.op;
    if (typeof op !== 'string' || !(AI_OPS as readonly string[]).includes(op)) throw new Invalid('unknown op');
    const locale = body.locale ?? 'en';
    if (locale !== 'en' && locale !== 'es') throw new Invalid('locale must be "en" or "es"');
    switch (op as AiOp) {
      case 'guessGoals':
        return { ok: true, value: { op: 'guessGoals', locale, input: readInput(body.input) } };
      case 'writeFeedText':
        return { ok: true, value: { op: 'writeFeedText', locale, goal: readGoal(body.goal), item: readItem(body.item) } };
      case 'generateTips': {
        const n = body.n;
        if (typeof n !== 'number' || !Number.isInteger(n) || n < LIMITS.minTips || n > LIMITS.maxTips) {
          throw new Invalid(`n must be a whole number from ${LIMITS.minTips} to ${LIMITS.maxTips}`);
        }
        return { ok: true, value: { op: 'generateTips', locale, goal: readGoal(body.goal), n } };
      }
    }
  } catch (error) {
    if (error instanceof Invalid) return fail(error.message);
    throw error;
  }
}

/* ---------------- responses ---------------- */

/** A line of card text: a string, not empty, within its limit and with no link in it. */
export function readLine(raw: unknown, max: number, what: string): string {
  if (typeof raw !== 'string') throw new Invalid(`${what} must be a string`);
  const text = cleanText(raw);
  if (!text) throw new Invalid(`${what} is empty`);
  if (text.length > max) throw new Invalid(`${what} is longer than ${max} characters`);
  if (HAS_LINK.test(text)) throw new Invalid(`${what} must not hold a link`);
  return text;
}

export function readCopy(raw: unknown, titleMax: number, bodyMax: number, what: string): Copy {
  if (!isRecord(raw)) throw new Invalid(`${what} must be an object`);
  return { title: readLine(raw.title, titleMax, `${what}.title`), body: readLine(raw.body, bodyMax, `${what}.body`) };
}

function readConfidence(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 1) throw new Invalid('confidence must be a number from 0 to 1');
  return raw;
}

function readGoalOut(raw: unknown): GoalOut {
  if (!isRecord(raw)) throw new Invalid('a goal must be an object');
  const confidence = readConfidence(raw.confidence);
  const reason = typeof raw.reason === 'string' ? cleanText(raw.reason) : null;
  if (reason === null || reason.length > LIMITS.reason) throw new Invalid('reason must be a short string');
  if (raw.kind === 'taxonomy') {
    if (typeof raw.goalId !== 'string' || raw.goalId.length > LIMITS.goalId || !SLUG.test(raw.goalId)) throw new Invalid('goalId must be a slug');
    return { kind: 'taxonomy', goalId: raw.goalId, confidence, reason };
  }
  if (raw.kind === 'custom') return { kind: 'custom', label: readLine(raw.label, LIMITS.label, 'label'), confidence, reason };
  throw new Invalid('goal.kind must be taxonomy or custom');
}

/**
 * Checks what the function answered (the app runs this on every response) and
 * what the function is about to answer. Strict: a wrong type, an empty or
 * overlong line, a fourth goal or a link in the copy fails the whole response.
 */
export function validateResponse<O extends AiOp>(op: O, data: unknown): Result<ResponseFor<O>> {
  try {
    if (!isRecord(data)) throw new Invalid('the response must be a JSON object');
    if (data.op !== undefined && data.op !== op) throw new Invalid('the response is for another op');
    let value: AiResponse;
    if (op === 'guessGoals') {
      if (!Array.isArray(data.goals)) throw new Invalid('goals must be a list');
      if (data.goals.length > LIMITS.maxGoals) throw new Invalid(`at most ${LIMITS.maxGoals} goals`);
      value = { op: 'guessGoals', goals: data.goals.map(readGoalOut) };
    } else if (op === 'writeFeedText') {
      value = { op: 'writeFeedText', ...readCopy(data, LIMITS.copyTitle, LIMITS.copyBody, 'copy') };
    } else {
      if (!Array.isArray(data.tips)) throw new Invalid('tips must be a list');
      if (data.tips.length < LIMITS.minTips || data.tips.length > LIMITS.maxTips) throw new Invalid('tips has the wrong length');
      value = { op: 'generateTips', tips: data.tips.map((t, i) => readCopy(t, LIMITS.tipTitle, LIMITS.tipBody, `tips[${i}]`)) };
    }
    return { ok: true, value: value as ResponseFor<O> };
  } catch (error) {
    if (error instanceof Invalid) return fail(error.message);
    throw error;
  }
}

/* ---------------- what the model must return ---------------- */

const COPY_PROPS = {
  title: { type: 'string', description: `Short title, at most ${LIMITS.copyTitle} characters.` },
  body: { type: 'string', description: `One or two short sentences, at most ${LIMITS.copyBody} characters.` },
};

/**
 * The JSON schema sent as `responseJsonSchema`. Only widely supported keywords
 * (type, properties, required, enum, items, min/maxItems, minimum/maximum):
 * lengths are stated in the descriptions and enforced in `normalize.ts`.
 */
export function modelSchema(req: AiRequest): JsonSchema {
  if (req.op === 'guessGoals') {
    return {
      type: 'object',
      properties: {
        goals: {
          type: 'array',
          maxItems: LIMITS.maxGoals,
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['taxonomy', 'custom'] },
              goalId: { type: 'string', description: 'An id from the GOALS list for kind "taxonomy". Empty for "custom".' },
              label: { type: 'string', description: `A short goal name for kind "custom", at most ${LIMITS.label} characters. Empty for "taxonomy".` },
              confidence: { type: 'number', minimum: 0, maximum: 1 },
              reason: { type: 'string', description: 'One short sentence, at most 120 characters.' },
            },
            required: ['kind', 'goalId', 'label', 'confidence', 'reason'],
            additionalProperties: false,
          },
        },
      },
      required: ['goals'],
      additionalProperties: false,
    };
  }
  const safe = { type: 'boolean', description: 'False when the goal is unsafe or harmful and you did not write for it.' };
  if (req.op === 'writeFeedText') {
    return {
      type: 'object',
      properties: { safe, ...COPY_PROPS },
      required: ['safe', 'title', 'body'],
      additionalProperties: false,
    };
  }
  return {
    type: 'object',
    properties: {
      safe,
      tips: {
        type: 'array',
        minItems: 0,
        maxItems: req.n,
        items: { type: 'object', properties: COPY_PROPS, required: ['title', 'body'], additionalProperties: false },
      },
    },
    required: ['safe', 'tips'],
    additionalProperties: false,
  };
}

export { Invalid };
