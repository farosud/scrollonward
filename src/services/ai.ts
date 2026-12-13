/**
 * The demo drop flow's `AiService` (text, voice and photo drops in onboarding).
 * Its text, link and voice guesses now come from the registry's `ai` service
 * (src/services/ai/types.ts): Gemini when AI is on, the local scorer when it
 * is off or fails. The photo guess is still a fixture: there is no vision yet.
 */
import { byId } from '@/src/data/taxonomy';
import type { DropKind, GoalId } from '@/src/types';

import type { AiGuessInput, AiGuessResult, AiLocale } from './ai/types';
import { demoPick } from './intent/demo';
import type { Guess, GuessInput } from './intent/guess';
import { getServices } from './registry';

export type IntentGuess = {
  /** Demo goal ids the board can show. Empty when the guess is not one of them, or there is no guess. */
  goalIds: GoalId[];
  confidence: 'high' | 'medium' | 'low';
  note?: string;
  /** Who read it: the model, the scorer on the device, or a fixture (the sample photo). */
  source?: 'ai' | 'local' | 'mock';
};

/** What the unfurl read from a link, when it could read anything. */
export type LinkMeta = Pick<GuessInput, 'title' | 'description' | 'author' | 'handle'>;

export interface AiService {
  guessFromLink(url: string, meta?: LinkMeta, locale?: AiLocale): Promise<IntentGuess>;
  guessFromPhoto(): Promise<IntentGuess>;
  guessFromText(text: string, locale?: AiLocale): Promise<IntentGuess>;
  guessFromVoice(locale?: AiLocale): Promise<IntentGuess>;
}

/** What the simulated recording "hears". The same words every time: there is no microphone in the demo. */
export const VOICE_SAMPLE = 'Something calm in the mornings, maybe meditation';

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const noCards = (name: string | undefined) => `Reads as “${name}”. No demo cards for that goal yet.`;

/**
 * A taxonomy guess as the board can use it. A goal the demo has no art for
 * comes back as "low, no goal" with a note that names it: never as another goal.
 */
export function toIntentGuess(guess: Guess): IntentGuess {
  const pick = demoPick(guess.goals.map((g) => ({ goalId: g.goalId, weight: g.score })));
  if (pick.unmapped && !pick.goalIds.length) {
    return { goalIds: [], confidence: 'low', note: noCards(byId(pick.unmapped)?.name) };
  }
  return { goalIds: pick.goalIds, confidence: guess.confidence, note: guess.note };
}

/**
 * The same, for an answer from the AI service. The scorer's answer is read
 * exactly as `toIntentGuess` always read it. A model's answer is ranked by its
 * confidences; a custom goal that leads is named, like any goal without demo cards.
 */
export function intentGuessOf(result: AiGuessResult): IntentGuess {
  if (result.local) return toIntentGuess(result.local);
  const lead = result.goals[0];
  if (!lead) return { goalIds: [], confidence: 'low', note: result.note };
  if (lead.kind === 'custom') return { goalIds: [], confidence: 'low', note: noCards(lead.label) };
  const pick = demoPick(result.goals.flatMap((g) => (g.kind === 'taxonomy' ? [{ goalId: g.goalId, weight: g.confidence }] : [])));
  if (pick.unmapped && !pick.goalIds.length) return { goalIds: [], confidence: 'low', note: noCards(byId(pick.unmapped)?.name) };
  return { goalIds: pick.goalIds, confidence: result.band, note: result.note };
}

/** The pause keeps the "reading..." moment on screen even when the answer is instant. */
async function guess(input: AiGuessInput, ms: number): Promise<IntentGuess> {
  const [result] = await Promise.all([getServices().ai.guessGoals(input), delay(ms)]);
  return { ...intentGuessOf(result), source: result.source };
}

export const mockAi: AiService = {
  guessFromLink(url, meta = {}, locale) {
    return guess({ kind: 'link', url, ...meta, locale }, 900);
  },
  async guessFromPhoto() {
    await delay(800);
    return {
      goalIds: ['paris', 'french'],
      confidence: 'medium',
      note: 'Vision mock: Eiffel Tower, Paris, travel',
      source: 'mock',
    };
  },
  guessFromText(text, locale) {
    return guess({ kind: 'text', text, locale }, 400);
  },
  async guessFromVoice(locale) {
    const heard = await guess({ kind: 'voice', transcript: VOICE_SAMPLE, locale }, 1800);
    // The sample always says the same thing. If neither the model nor the scorer places it, the demo answer stands.
    if (heard.confidence === 'low' || !heard.goalIds.length) return { goalIds: ['calm'], confidence: 'high', note: `“${VOICE_SAMPLE}”`, source: 'mock' };
    return { ...heard, note: `“${VOICE_SAMPLE}”` };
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
