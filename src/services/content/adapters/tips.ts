/** Generated text: tidbits and three-tip carousels, built from templates and the goal. Never touches the network. */
import { hash, createRng } from '../rng';
import { tidbitsFor, tipsFor } from '../catalog/text';
import { LESSON_CATALOG } from '../catalog/lessons';
import type { ContentItem, GoalInfo, SourceAdapter } from '../types';

const THEMES = ['3 beginner tips', '3 tips for this week', '3 small upgrades'];
/** How many times the tips are dealt again in a new order before the source runs out. */
const ROUNDS = 3;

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

export function createTipsAdapter(): SourceAdapter {
  return {
    id: 'tips',
    kind: 'text',
    mode: 'generated',
    types: ['tidbit', 'tip'],
    async fetch({ goal, cursor, limit = 8 }) {
      const all = build(goal);
      const start = Number(cursor) || 0;
      const end = start + limit;
      return { items: all.slice(start, end), cursor: String(end), exhausted: end >= all.length };
    },
  };
}
