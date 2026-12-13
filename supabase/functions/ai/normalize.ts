/**
 * From the JSON a model wrote to the response the function sends. The model
 * was given a schema, and is still not trusted: every field is checked again
 * here, goal ids are held against the taxonomy, and anything off is
 * `bad_model_output` (the client then falls back; there is no retry).
 */
import { mapGoals, type RawGoal, type TaxonomyLookup } from './mapping.ts';
import { Invalid, LIMITS, isRecord, readCopy, validateResponse, type AiRequest, type AiResponse } from './schema.ts';

export type Parsed =
  | { ok: true; value: AiResponse }
  | { ok: false; error: 'bad_model_output' | 'blocked'; detail: string };

const bad = (detail: string): Parsed => ({ ok: false, error: 'bad_model_output', detail });

function readRawGoal(raw: unknown): RawGoal {
  if (!isRecord(raw)) throw new Invalid('a goal is not an object');
  const { kind, goalId, label, confidence, reason } = raw;
  if (kind !== 'taxonomy' && kind !== 'custom') throw new Invalid('goal.kind is not taxonomy or custom');
  if (typeof confidence !== 'number' || !Number.isFinite(confidence)) throw new Invalid('confidence is not a number');
  if (goalId !== undefined && typeof goalId !== 'string') throw new Invalid('goalId is not a string');
  if (label !== undefined && typeof label !== 'string') throw new Invalid('label is not a string');
  if (reason !== undefined && typeof reason !== 'string') throw new Invalid('reason is not a string');
  // `kind` is only the model's opinion: `mapGoals` decides from the id and the label what the goal really is.
  return { kind, goalId, label, confidence, reason };
}

/** `raw` is the parsed JSON from `gemini.ts`. `lookup` is the taxonomy the goal ids must come from. */
export function parseModelOutput(req: AiRequest, raw: unknown, lookup: TaxonomyLookup): Parsed {
  try {
    if (!isRecord(raw)) return bad('not an object');

    if (req.op === 'guessGoals') {
      if (!Array.isArray(raw.goals)) return bad('goals is not a list');
      // The schema says three. A model that sends a flood is not answering the question.
      if (raw.goals.length > 10) return bad('too many goals');
      const goals = mapGoals(raw.goals.map(readRawGoal), lookup);
      const checked = validateResponse('guessGoals', { goals });
      return checked.ok ? checked : bad(checked.error);
    }

    if (typeof raw.safe !== 'boolean') return bad('safe is not a boolean');
    // The model's own "I will not write for this goal". The client shows its mock copy instead.
    if (!raw.safe) return { ok: false, error: 'blocked', detail: 'model marked the goal unsafe' };

    if (req.op === 'writeFeedText') {
      const checked = validateResponse('writeFeedText', readCopy(raw, LIMITS.copyTitle, LIMITS.copyBody, 'copy'));
      return checked.ok ? checked : bad(checked.error);
    }

    if (!Array.isArray(raw.tips)) return bad('tips is not a list');
    if (raw.tips.length < req.n) return bad(`fewer than ${req.n} tips`);
    const tips = raw.tips.slice(0, req.n).map((t, i) => readCopy(t, LIMITS.tipTitle, LIMITS.tipBody, `tips[${i}]`));
    if (new Set(tips.map((t) => t.title.toLowerCase())).size !== tips.length) return bad('the same tip twice');
    const checked = validateResponse('generateTips', { tips });
    return checked.ok ? checked : bad(checked.error);
  } catch (error) {
    if (error instanceof Invalid) return bad(error.message);
    throw error;
  }
}
