/**
 * The goal taxonomy: about 400 goals across life areas, in English and
 * Spanish, with lookup, fuzzy search and free text matching. Pure data and
 * pure functions: no assets, no React.
 */
import { GOAL_AREAS, type Goal, type GoalArea, type GoalId } from '@/src/domain';

import { CREATIVITY, DANCE, MUSIC, STYLE } from './seed/arts';
import { FITNESS, HEALTH, SPORTS } from './seed/body';
import { COMMUNITY, COOKING, HOME, MINDFULNESS, RELATIONSHIPS } from './seed/life';
import type { SeedArea } from './seed/types';
import { CAREER, LEARNING, MONEY, TECH } from './seed/work';
import { LANGUAGES, OUTDOORS, TRAVEL } from './seed/world';

const SEED: SeedArea[] = [
  FITNESS, SPORTS, HEALTH, DANCE, MUSIC, CREATIVITY, STYLE, LANGUAGES, TRAVEL, OUTDOORS,
  CAREER, MONEY, LEARNING, TECH, COOKING, HOME, MINDFULNESS, RELATIONSHIPS, COMMUNITY,
];

export const TAXONOMY: readonly Goal[] = SEED.flatMap(({ area, rows }) =>
  rows.map(([id, name, nameEs, keywords, local]) => {
    const goal: Goal = {
      id,
      name,
      nameEs,
      area,
      keywords: keywords.split(',').map((k) => normalize(k)).filter(Boolean),
    };
    if (local === 'L') goal.local = true;
    return goal;
  }),
);

export { GOAL_AREAS };

/* ---------------- text ---------------- */

/** Lowercase, without accents or punctuation. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const STOP = new Set(
  ('a an the to of in on at for and or my me i we you it is be do want with without more every your this that ' +
    'un una el la los las de del en y o mi me yo que con sin mas cada por para al lo se es quiero ' +
    'basics basic learn aprender start try ' +
    'http https www com youtube youtu watch video videos official instagram tiktok reel reels html org net shorts')
    .split(' '),
);

/** A light stem so run/running, dance/dancing, bailar/baile, libro/libros meet. */
export function stem(token: string): string {
  let t = token;
  if (t.length >= 5 && t.endsWith('s') && !/(ss|us|is)$/.test(t)) t = t.slice(0, t.endsWith('es') && !/[aeiou]es$/.test(t) && t.length >= 6 ? -2 : -1);
  if (t.length >= 7 && /(ando|iendo)$/.test(t)) t = t.replace(/(ando|iendo)$/, '');
  else if (t.length >= 6 && t.endsWith('ing')) t = t.slice(0, -3).replace(/([bdgmnprt])\1$/, '$1');
  else if (t.length >= 5 && /[^aeiou](ar|er|ir)$/.test(t)) t = t.slice(0, -2);
  if (t.length >= 5 && /[aeo]$/.test(t)) t = t.slice(0, -1);
  return t;
}

export function tokens(text: string): string[] {
  return normalize(text)
    .split(' ')
    .filter((t) => t && !STOP.has(t))
    .map(stem);
}

function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  // One edit apart: same after skipping one character somewhere.
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const [ra, rb] = [a.slice(i), b.slice(i)];
  return ra.slice(1) === rb.slice(1) || ra.slice(1) === rb || ra === rb.slice(1);
}

/* ---------------- index ---------------- */

type Entry = { goal: Goal; name: Set<string>; keys: Set<string>; phrases: string[][] };

const BY_ID = new Map<GoalId, Goal>(TAXONOMY.map((g) => [g.id, g]));

const ENTRIES: Entry[] = TAXONOMY.map((goal) => {
  const phrases = goal.keywords.map((k) => tokens(k)).filter((p) => p.length > 0);
  return {
    goal,
    name: new Set([...tokens(goal.name), ...tokens(goal.nameEs)]),
    keys: new Set(phrases.flat()),
    phrases: phrases.filter((p) => p.length > 1),
  };
});

const DF = new Map<string, number>();
for (const e of ENTRIES) for (const t of new Set([...e.name, ...e.keys])) DF.set(t, (DF.get(t) ?? 0) + 1);
const VOCAB = [...DF.keys()];

/** Rare words say more than common ones: "tango" beats "learn". */
function weight(token: string): number {
  return Math.log(1 + TAXONOMY.length / (DF.get(token) ?? 1)) / Math.log(1 + TAXONOMY.length);
}

export function byId(id: GoalId): Goal | undefined {
  return BY_ID.get(id);
}

export function byArea(area: GoalArea): Goal[] {
  return TAXONOMY.filter((g) => g.area === area);
}

export type GoalMatch = { goal: Goal; score: number; /** 0 to 1. */ confidence: number };

function rank(text: string, opts: { prefix: boolean; limit: number }): GoalMatch[] {
  const input = [...new Set(tokens(text))];
  if (!input.length) return [];
  // Each input token resolves to the vocabulary words it hits, and how well.
  const hits = new Map<string, number>();
  for (const t of input) {
    if (DF.has(t)) hits.set(t, 1);
    else {
      for (const v of VOCAB) {
        const q = near(t, v) ? 0.7 : opts.prefix && t.length >= 2 && v.startsWith(t) ? 0.6 : 0;
        if (q > (hits.get(v) ?? 0)) hits.set(v, q);
      }
    }
  }
  const out: GoalMatch[] = [];
  for (const e of ENTRIES) {
    let score = 0;
    let named = 0;
    for (const [t, q] of hits) {
      if (e.name.has(t)) {
        score += 3 * q * weight(t);
        named++;
      } else if (e.keys.has(t)) score += 2 * q * weight(t);
    }
    if (!score) continue;
    if (named > 1) score += named * 0.75;
    for (const p of e.phrases) if (p.every((t) => hits.has(t))) score += 0.5 * p.length;
    out.push({ goal: e.goal, score, confidence: 1 - Math.exp(-score / 2.2) });
  }
  return out.sort((a, b) => b.score - a.score || a.goal.name.length - b.goal.name.length || a.goal.id.localeCompare(b.goal.id)).slice(0, opts.limit);
}

/** Type-ahead search over names and keywords in both languages. Forgives typos and prefixes. */
export function search(query: string, limit = 20): Goal[] {
  return rank(query, { prefix: true, limit }).map((m) => m.goal);
}

/** Ranks goals for a free text, a title or a URL. Best first, empty when nothing fits. */
export function match(text: string, limit = 5): GoalMatch[] {
  return rank(text, { prefix: false, limit });
}
