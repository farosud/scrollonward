import { byId } from '@/src/data/taxonomy';
import type { DropKind, GoalId } from '@/src/types';

import { demoPick } from './intent/demo';
import { guessGoals, type Guess, type GuessInput } from './intent/guess';

export type IntentGuess = {
  /** Demo goal ids the board can show. Empty when the guess is not one of them, or there is no guess. */
  goalIds: GoalId[];
  confidence: 'high' | 'medium' | 'low';
  note?: string;
};

/** What the unfurl read from a link, when it could read anything. */
export type LinkMeta = Pick<GuessInput, 'title' | 'description' | 'author' | 'handle'>;

export interface AiService {
  guessFromLink(url: string, meta?: LinkMeta): Promise<IntentGuess>;
  guessFromPhoto(): Promise<IntentGuess>;
  guessFromText(text: string): Promise<IntentGuess>;
  guessFromVoice(): Promise<IntentGuess>;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A taxonomy guess as the board can use it. A goal the demo has no art for
 * comes back as "low, no goal" with a note that names it: never as another goal.
 */
export function toIntentGuess(guess: Guess): IntentGuess {
  const pick = demoPick(guess.goals.map((g) => ({ goalId: g.goalId, weight: g.score })));
  if (pick.unmapped && !pick.goalIds.length) {
    return { goalIds: [], confidence: 'low', note: `Reads as “${byId(pick.unmapped)?.name}”. No demo cards for that goal yet.` };
  }
  return { goalIds: pick.goalIds, confidence: guess.confidence, note: guess.note };
}

export const mockAi: AiService = {
  async guessFromLink(url: string, meta: LinkMeta = {}) {
    await delay(900);
    return toIntentGuess(guessGoals({ ...meta, url }));
  },
  async guessFromPhoto() {
    await delay(800);
    return {
      goalIds: ['paris', 'french'],
      confidence: 'medium',
      note: 'Vision mock: Eiffel Tower, Paris, travel',
    };
  },
  async guessFromText(text: string) {
    await delay(400);
    return toIntentGuess(guessGoals({ text }));
  },
  async guessFromVoice() {
    await delay(1800);
    return {
      goalIds: ['calm'],
      confidence: 'high',
      note: '“Something calm in the mornings, maybe meditation”',
    };
  },
};

export function dropKindLabel(kind: DropKind): string {
  switch (kind) {
    case 'link':
      return 'Link';
    case 'photo':
      return 'Photo';
    case 'text':
      return 'Text';
    case 'voice':
      return 'Voice';
  }
}
