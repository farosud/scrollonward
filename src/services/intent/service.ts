/**
 * `IntentService` over the AI service: a drop goes to `ai.guessGoals` (Gemini
 * when it is on, the local scorer otherwise) and comes back as chips.
 *
 * When the answer is the scorer's (AI off, or any failure) the chips, the band
 * and the note are the scorer's own, exactly as before there was an AI layer.
 */
import type { Drop, DropInput } from '@/src/domain';

import type { AiGoalService, AiGuessInput, AiGuessResult, AiLocale } from '../ai/types';
import type { IntentResult, IntentService } from '../types';

/** What a drop gives the guesser to read. A link is read field by field: a title outweighs a slug or a handle. */
export function aiInputFor(drop: Drop | DropInput, locale?: AiLocale): AiGuessInput {
  switch (drop.kind) {
    case 'link':
      return { kind: 'link', url: drop.url, title: drop.title, description: drop.description, author: drop.author, locale };
    case 'photo':
      return { kind: 'photo', caption: drop.labels.join(', '), locale };
    case 'text':
      return { kind: 'text', text: drop.text, locale };
    case 'voice':
      return { kind: 'voice', transcript: drop.transcript, locale };
  }
}

/** Taxonomy goals become chips; goals the taxonomy does not have ride along as `custom`. */
export function toIntentResult(result: AiGuessResult): IntentResult {
  const out: IntentResult = {
    chips: result.goals.flatMap((g) => (g.kind === 'taxonomy' ? [{ goalId: g.goalId, confidence: g.confidence }] : [])),
    band: result.band,
    note: result.note,
    question: result.band === 'low' ? 'What do you want from this?' : undefined,
    source: result.source,
  };
  const custom = result.goals.flatMap((g) => (g.kind === 'custom' ? [{ label: g.label, confidence: g.confidence }] : []));
  if (custom.length) out.custom = custom;
  return out;
}

/** `getAi` is read on every call, so a service swapped in the registry is picked up. */
export function createIntentService(getAi: () => AiGoalService): IntentService {
  return {
    async chipsForDrop(drop, context) {
      return toIntentResult(await getAi().guessGoals(aiInputFor(drop, context?.locale)));
    },
  };
}
