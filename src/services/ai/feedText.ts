/**
 * AI text for the feed, without ever making the feed wait.
 *
 * The tips adapter and the engine ask this, synchronously, for text the AI
 * service already holds. When there is none yet, the request goes out in the
 * background and the caller deals its mock text now; the AI text is used the
 * next time those cards are dealt (a later page of tips, Explore, a feed that
 * starts over). So a slow or failing function costs the feed nothing.
 *
 * Calls are kept few: one `generateTips` per goal and language for as long as
 * the app runs, one `writeFeedText` per card, and the callers only allow a few
 * new ones per page. With AI off (`ai.peek` absent) this does nothing at all.
 */
import type { FeedTextSource, GoalInfo, Locale } from '../content/types';
import { MAX_TIPS } from './local';
import type { AiGoalRef, AiGoalService } from './types';

/** How many tips are asked for per goal: two carousels of three. */
export const AI_TIPS_PER_GOAL = MAX_TIPS;

const refOf = (goal: GoalInfo, locale: Locale): AiGoalRef => ({ id: goal.id, name: locale === 'es' ? goal.nameEs : goal.name });

export function createFeedText(getAi: () => AiGoalService | undefined): FeedTextSource {
  /** What has been asked for already. A request that fell back is not asked again in this run of the app. */
  const asked = new Set<string>();
  const once = (key: string, ask: () => Promise<unknown>) => {
    if (asked.has(key)) return false;
    asked.add(key);
    // The service never rejects; if a test double does, the feed must still not hear about it.
    void ask().catch(() => undefined);
    return true;
  };

  return {
    tips(goal, locale) {
      const ai = getAi();
      if (!ai?.peek) return undefined;
      const ref = refOf(goal, locale);
      const have = ai.peek.tips(ref, AI_TIPS_PER_GOAL, locale);
      if (have) return have.map((t) => ({ title: t.title, detail: t.body }));
      once(`tips|${goal.id}|${locale}`, () => ai.generateTips(ref, AI_TIPS_PER_GOAL, locale));
      return undefined;
    },

    copy(goal, item, locale, mayAsk) {
      const ai = getAi();
      if (!ai?.peek) return { asked: false };
      const ref = refOf(goal, locale);
      const card = { type: item.type, title: item.title, body: item.body };
      const text = ai.peek.feedText(ref, card, locale);
      if (text) return { text, asked: false };
      if (!mayAsk) return { asked: false };
      return { asked: once(`copy|${goal.id}|${locale}|${item.type}|${item.title}|${item.body}`, () => ai.writeFeedText(ref, card, locale)) };
    },
  };
}
