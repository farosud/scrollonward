/**
 * Generated text: tidbits and three-tip carousels, built from templates and the goal.
 * On its own it never touches the network. With a `text` source (AI on) it also
 * deals what the AI has already written, and never waits for what it has not.
 */
import type { TipDetail } from '@/src/domain';

import { hash, createRng } from '../rng';
import { tidbitsFor, tipsFor } from '../catalog/text';
import { LESSON_CATALOG } from '../catalog/lessons';
import type { ContentItem, FeedTextSource, GoalInfo, Locale, SourceAdapter } from '../types';

const THEMES = ['3 beginner tips', '3 tips for this week', '3 small upgrades'];
/** How many times the tips are dealt again in a new order before the source runs out. */
const ROUNDS = 3;
/** New AI copy asked for per page of this source, at most. The rest waits for a later page. */
const AI_COPY_PER_PAGE = 2;

const AI_TEXT = {
  en: { title: '3 tips written for you', body: 'Swipe sideways through the tips.', meta: 'Written with AI for your goal', note: 'Written with AI' },
  es: { title: '3 consejos escritos para ti', body: 'Desliza hacia el costado para ver los consejos.', meta: 'Escrito con IA para tu meta', note: 'Escrito con IA' },
};

function build(goal: GoalInfo): ContentItem[] {
  const tidbits = tidbitsFor(goal).map<ContentItem>((t, n) => ({
    key: `tidbit:${goal.id}:${n}`,
    source: 'tips',
    type: 'tidbit',
    goal: goal.ref,
    title: t.curated ? 'Did you know?' : 'Worth knowing',
    body: t.text,
    meta: t.curated ? 'Tidbit · source linked' : 'Tidbit · a ScrollOnward note',
    kicker: `${goal.short} tidbit`,
    planTitle: t.curated ? `Share a ${goal.short.toLowerCase()} fact with a friend` : `One small step toward: ${goal.name}`,
    takeaways: [],
    sourceNote: t.curated ? 'Fact checked, source linked' : 'A ScrollOnward note',
  }));

  const all = tipsFor(goal);
  const per = Math.floor(all.length / 3);
  const creator = goal.catalog ? LESSON_CATALOG[goal.catalog].creators[0] : '@scrollonward.tips';
  const carousels: ContentItem[] = [];
  for (let round = 0; round < ROUNDS; round++) {
    // Round 0 keeps the written order (the classic three first); later rounds remix.
    const deck = round === 0 ? all : createRng(hash(`${goal.id}|tips|${round}`)).shuffle(all);
    for (let c = 0; c < per; c++) {
      const tips = deck.slice(c * 3, c * 3 + 3);
      const n = round * per + c;
      carousels.push({
        key: `tips:${goal.id}:${n}`,
        source: 'tips',
        type: 'tip',
        goal: goal.ref,
        title: THEMES[n % THEMES.length],
        body: 'Swipe sideways through the tips.',
        meta: `Summarized from ${creator}`,
        kicker: `${goal.short} tips`,
        planTitle: `Try one tip: ${tips[n % 3].title.replace(/\.$/, '')}`,
        takeaways: tips.map((t) => t.title.replace(/\.$/, '')),
        creator,
        tips,
      });
    }
  }

  // Tidbit, tips, tidbit, tips: so one page feeds both kinds of card.
  const out: ContentItem[] = [];
  for (let i = 0; i < Math.max(tidbits.length, carousels.length); i++) {
    if (tidbits[i]) out.push(tidbits[i]);
    if (carousels[i]) out.push(carousels[i]);
  }
  return out;
}

/** The AI's tips as carousels of three, with keys of their own and a line that says who wrote them. */
function aiCarousels(goal: GoalInfo, tips: TipDetail[], locale: Locale): ContentItem[] {
  const words = AI_TEXT[locale];
  const out: ContentItem[] = [];
  for (let c = 0; c + 3 <= tips.length; c += 3) {
    const three = tips.slice(c, c + 3);
    out.push({
      key: `tips:${goal.id}:ai:${locale}:${c / 3}`,
      source: 'tips',
      type: 'tip',
      goal: goal.ref,
      title: words.title,
      body: words.body,
      meta: words.meta,
      kicker: `${goal.short} tips`,
      planTitle: `Try one tip: ${three[0].title.replace(/\.$/, '')}`,
      takeaways: three.map((t) => t.title.replace(/\.$/, '')),
      tips: three,
    });
  }
  return out;
}

export type TipsDeps = {
  /** AI text, when AI is on. Absent, this adapter is exactly the offline one. */
  text?: FeedTextSource;
};

export function createTipsAdapter(deps: TipsDeps = {}): SourceAdapter {
  return {
    id: 'tips',
    kind: 'text',
    mode: 'generated',
    types: ['tidbit', 'tip'],
    async fetch({ goal, cursor, limit = 8, locale }) {
      const all = build(goal);
      // "16", or "16+ai" once the AI's carousels have been dealt in this stream.
      const [position, flag] = (cursor ?? '').split('+');
      const start = Number(position) || 0;
      const end = start + limit;
      let items = all.slice(start, end);
      let dealt = flag === 'ai';

      const ai = deps.text;
      if (ai) {
        if (!dealt) {
          // Here already, or not yet: either way this page goes out now.
          const tips = ai.tips(goal, locale);
          const carousels = tips ? aiCarousels(goal, tips, locale) : [];
          if (carousels.length) {
            items = [...carousels, ...items];
            dealt = true;
          }
        }
        // The demo goals' tidbits are checked facts and stay as written. A template note for any other goal may be reworded.
        let budget = AI_COPY_PER_PAGE;
        items = items.map((item) => {
          if (goal.catalog || item.type !== 'tidbit') return item;
          const { text, asked } = ai.copy(goal, item, locale, budget > 0);
          if (asked) budget -= 1;
          return text ? { ...item, title: text.title, body: text.body, sourceNote: AI_TEXT[locale].note } : item;
        });
      }

      return { items, cursor: dealt ? `${end}+ai` : String(end), exhausted: end >= all.length };
    },
  };
}
