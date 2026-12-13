/**
 * The AI layer the app talks to. One interface, two implementations:
 * `local.ts` (the goal scorer and the mock copy: no network, always works) and
 * `gemini.ts` (the `ai` Supabase Edge Function, which falls back to the local
 * one on any failure). Screens and the feed only ever see this interface,
 * through `getServices().ai`.
 *
 * Not to be confused with `src/services/ai.ts`, the older `AiService` the demo
 * drop flow calls: that one now asks this one.
 */
import type { CardType } from '@/src/domain';

import type { Guess } from '../intent/guess';

export type AiLocale = 'en' | 'es';

/** What a drop gives us to read. A link comes with whatever the unfurl could learn about it. */
export type AiGuessInput = (
  | { kind: 'link'; url: string; title?: string; description?: string; author?: string; handle?: string }
  | { kind: 'text'; text: string }
  | { kind: 'voice'; transcript: string }
  | { kind: 'photo'; caption: string }
) & { locale?: AiLocale };

export type AiGoal =
  /** `goalId` is always a real id from src/data/taxonomy. */
  | { kind: 'taxonomy'; goalId: string; /** 0 to 1. */ confidence: number; reason: string }
  /** A goal the taxonomy does not have, by name. Only the AI path makes these. */
  | { kind: 'custom'; label: string; /** 0 to 1. */ confidence: number; reason: string };

export type AiBand = 'high' | 'medium' | 'low';

export type AiGuessResult = {
  /** At most three, best first. Empty when nothing points to a goal: never a default. */
  goals: AiGoal[];
  /** Who answered: the model, or the scorer on the device. */
  source: 'ai' | 'local';
  /** high: one clear goal. medium: pick from the goals. low: ask the user. */
  band: AiBand;
  /** What the guess rests on, in words. */
  note?: string;
  /** The scorer's own answer, when it wrote this result, so the drop flow reads it exactly as before. */
  local?: Guess;
};

/** A goal by name, with its taxonomy id when it has one. */
export type AiGoalRef = { id?: string; name: string };

/** The feed item the copy is for. */
export type AiFeedItem = { type: CardType; title: string; body?: string };

export type AiCopy = { title: string; body: string };

export type AiCopyResult = AiCopy & { source: 'ai' | 'mock' };

export type AiTipsResult = { tips: AiCopy[]; source: 'ai' | 'mock' };

export interface AiGoalService {
  /** Up to three goals a drop points to. Never throws. */
  guessGoals(input: AiGuessInput): Promise<AiGuessResult>;
  /** Short, positive card copy for a feed item about a goal. Never throws. */
  writeFeedText(goal: AiGoalRef, item: AiFeedItem, locale?: AiLocale): Promise<AiCopyResult>;
  /** `n` short, concrete, positive tips for a goal. Never throws. */
  generateTips(goal: AiGoalRef, n: number, locale?: AiLocale): Promise<AiTipsResult>;
  /**
   * Only on a service that can ask a model: what it already holds from one,
   * answered at once and without asking. The feed reads AI text through this,
   * so it never waits on the network. Absent means "AI is off".
   */
  peek?: {
    tips(goal: AiGoalRef, n: number, locale?: AiLocale): AiCopy[] | undefined;
    feedText(goal: AiGoalRef, item: AiFeedItem, locale?: AiLocale): AiCopy | undefined;
  };
}

const HIGH = 0.8;
const MEDIUM = 0.5;
/** A runner-up this close to the leader makes it a toss-up, as in the local scorer. */
const CLEAR_RATIO = 0.75;

/** The band for goals that only carry a confidence (the model's): the same three steps the scorer uses. */
export function bandOf(goals: readonly { confidence: number }[]): AiBand {
  const [top, rival] = goals;
  if (!top) return 'low';
  const clear = !rival || rival.confidence <= CLEAR_RATIO * top.confidence;
  return top.confidence >= HIGH && clear ? 'high' : top.confidence >= MEDIUM ? 'medium' : 'low';
}
