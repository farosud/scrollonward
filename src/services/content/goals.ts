/**
 * Resolves whatever the app calls a goal (a demo id, a taxonomy id or the text
 * of a chip) into a `GoalInfo` the adapters can write content for.
 */
import { GOAL_SHORT } from '@/src/data/feed';
import { GOALS, TAXONOMY_TO_DEMO } from '@/src/data/goals';
import { byId, match } from '@/src/data/taxonomy';
import { slugify, type Goal, type GoalArea } from '@/src/domain';

import type { CatalogKey, GoalInfo } from './types';

/** The taxonomy goal each demo goal stands for. */
export const DEMO_TO_TAXONOMY: Record<CatalogKey, string> = {
  tango: 'dance-tango',
  paris: 'visit-paris',
  french: 'learn-french',
  run: 'run-10k',
  calm: 'meditate-every-morning',
  hike: 'hike-aconcagua',
  pottery: 'pottery-class',
  cook: 'cook-at-home',
  read: 'read-24-books',
  bando: 'learn-bandoneon',
};

const DEMO_AREA: Record<CatalogKey, GoalArea> = {
  tango: 'dance',
  paris: 'travel',
  french: 'languages',
  run: 'fitness',
  calm: 'mindfulness',
  hike: 'outdoors',
  pottery: 'creativity',
  cook: 'cooking',
  read: 'learning',
  bando: 'music',
};

const LEADING_VERB =
  /^(learn to|learn|dance|take|go to|go|play|start|practice|do|try|visit|run|build|make|get|become|master|nail|join|read|write|cook|bake|grow|improve|explore|study|speak|sing|draw|paint)\s+(?:(?:a|an|the|my|more)\s+)?/i;

/** "Dance salsa" -> "Salsa", "Go to a milonga" -> "Milonga". */
export function shortName(name: string): string {
  const rest = name.trim().replace(LEADING_VERB, '').trim();
  const pick = rest.length >= 3 ? rest : name.trim();
  const words = pick.split(/\s+/).slice(0, 3).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isCatalogKey(ref: string): ref is CatalogKey {
  return Object.prototype.hasOwnProperty.call(DEMO_TO_TAXONOMY, ref);
}

function fromTaxonomy(ref: string, goal: Goal): GoalInfo {
  const catalog = TAXONOMY_TO_DEMO[goal.id];
  return {
    ref,
    id: goal.id,
    name: goal.name,
    nameEs: goal.nameEs,
    short: shortName(goal.name),
    area: goal.area,
    local: !!goal.local || !!catalog,
    ...(catalog ? { catalog } : null),
  };
}

const cache = new Map<string, GoalInfo>();

/**
 * Never fails: an unknown text becomes a goal named after the text, with
 * generic content. Demo ids keep their demo title ("Run a 10k").
 */
export function resolveGoal(ref: string): GoalInfo {
  const hit = cache.get(ref);
  if (hit) return hit;
  const info = resolve(ref);
  cache.set(ref, info);
  return info;
}

function resolve(ref: string): GoalInfo {
  if (isCatalogKey(ref)) {
    const demo = GOALS.find((g) => g.id === ref);
    const tax = byId(DEMO_TO_TAXONOMY[ref]);
    const name = demo?.title ?? tax?.name ?? ref;
    return {
      ref,
      id: DEMO_TO_TAXONOMY[ref],
      name,
      nameEs: tax?.nameEs ?? name,
      short: GOAL_SHORT[ref] ?? shortName(name),
      area: tax?.area ?? DEMO_AREA[ref],
      // Every demo goal has curated places and events.
      local: true,
      catalog: ref,
    };
  }
  const exact = byId(ref) ?? byId(slugify(ref));
  if (exact) return fromTaxonomy(ref, exact);

  const text = ref.trim().replace(/\s+/g, ' ');
  const best = match(text, 1)[0];
  if (best && best.confidence >= 0.6) return fromTaxonomy(ref, best.goal);

  const name = text ? text.charAt(0).toUpperCase() + text.slice(1) : 'My goal';
  return {
    ref,
    id: slugify(text) || 'my-goal',
    name,
    nameEs: name,
    short: shortName(name),
    area: best ? best.goal.area : 'learning',
    local: false,
  };
}
