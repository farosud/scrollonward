/**
 * The AI service with no AI in it: the deterministic goal scorer and the tips
 * and tidbits the app already ships. No network, no keys, no clock. It is what
 * the app runs on when AI is off, and what the Gemini adapter answers with
 * whenever the function cannot.
 */
import { tidbitsFor, tipsFor } from '../content/catalog/text';
import { resolveGoal } from '../content/goals';
import { guessGoals, type GuessInput } from '../intent/guess';
import type { AiCopy, AiCopyResult, AiFeedItem, AiGoalRef, AiGoalService, AiGuessInput, AiGuessResult, AiTipsResult } from './types';

/** How many tips one call may ask for. The same number the function allows. */
export const MAX_TIPS = 6;

/** What the scorer reads from each kind of drop. A link is read field by field: a title outweighs a slug or a handle. */
export function scorerInput(input: AiGuessInput): GuessInput {
  switch (input.kind) {
    case 'link':
      return { url: input.url, title: input.title, description: input.description, author: input.author, handle: input.handle };
    case 'text':
      return { text: input.text };
    case 'voice':
      return { text: input.transcript };
    case 'photo':
      return { text: input.caption };
  }
}

/** The scorer's guess in the AI result shape. Its own answer rides along in `local`. */
export function localGuess(input: AiGuessInput): AiGuessResult {
  const guess = guessGoals(scorerInput(input));
  return {
    goals: guess.goals.map((g) => ({ kind: 'taxonomy', goalId: g.goalId, confidence: g.confidence, reason: g.why.slice(0, 2).join(', ') })),
    source: 'local',
    band: guess.confidence,
    note: guess.note,
    local: guess,
  };
}

const infoOf = (goal: AiGoalRef) => resolveGoal(goal.id || goal.name);

/** The card's own words when it has them; otherwise the goal's first tidbit from the catalog. */
export function localFeedText(goal: AiGoalRef, item: AiFeedItem): AiCopy {
  const tidbit = tidbitsFor(infoOf(goal))[0];
  return {
    title: item.title.trim() || (tidbit?.curated ? 'Did you know?' : 'Worth knowing'),
    body: item.body?.trim() || tidbit?.text || '',
  };
}

/** The first `n` tips the catalog has for the goal (hand written for the demo goals, templates for the rest). */
export function localTips(goal: AiGoalRef, n: number): AiCopy[] {
  const all = tipsFor(infoOf(goal));
  const count = Math.max(1, Math.min(MAX_TIPS, Math.floor(n) || 1));
  return Array.from({ length: Math.min(count, all.length) }, (_, i) => ({ title: all[i].title, body: all[i].detail }));
}

export function createLocalAiService(): AiGoalService {
  return {
    async guessGoals(input): Promise<AiGuessResult> {
      return localGuess(input);
    },
    async writeFeedText(goal, item): Promise<AiCopyResult> {
      return { ...localFeedText(goal, item), source: 'mock' };
    },
    async generateTips(goal, n): Promise<AiTipsResult> {
      return { tips: localTips(goal, n), source: 'mock' };
    },
  };
}
