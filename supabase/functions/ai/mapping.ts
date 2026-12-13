/**
 * From what a model says to goals the app can trust. A goal id is kept only
 * when the taxonomy has it; anything else becomes a custom goal with a name,
 * or is dropped. Used twice: by the function (against its generated taxonomy)
 * and by the app (against the taxonomy it ships), so a model can never plant
 * an id neither side knows.
 */
import { LIMITS, SLUG, cleanText, clip, type GoalOut } from './schema.ts';

/** How the taxonomy is asked. `idForName` lets "Learn guitar" as a custom label land on its goal. */
export type TaxonomyLookup = {
  has(id: string): boolean;
  idForName?(name: string): string | undefined;
};

/** One goal as the model wrote it. Types are checked before this point; values are not trusted. */
export type RawGoal = { kind?: string; goalId?: string; label?: string; confidence: number; reason?: string };

export function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

/** Folds case and accents, so "Aprender Francés" and "aprender frances" are one name. */
export function nameKey(text: string): string {
  return cleanText(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** "learn-ukulele" -> "Learn ukulele": the name an unknown but well-formed id stands for. */
function labelFromSlug(id: string): string {
  const words = id.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const HAS_LINK = /(?:https?:\/\/|www\.)\S/i;

function customLabel(raw: string): string {
  const label = cleanText(raw).replace(/^["'“”]+|["'“”.]+$/g, '');
  if (!label || label.length > LIMITS.label || HAS_LINK.test(label) || !/[\p{L}]/u.test(label)) return '';
  return label;
}

/**
 * At most three goals, best first, none twice.
 * - a known id stays a taxonomy goal;
 * - an unknown id, or a custom goal, is kept as a custom goal when it has a
 *   usable name (its label, or the words of a well-formed id), unless that
 *   name is a taxonomy goal's own name, in which case it is that goal;
 * - anything else is dropped.
 * Confidence is clamped to 0..1 and the reason is cut to its limit.
 */
export function mapGoals(raw: readonly RawGoal[], lookup: TaxonomyLookup, max: number = LIMITS.maxGoals): GoalOut[] {
  const out: GoalOut[] = [];
  const seen = new Set<string>();
  const ranked = raw
    .map((goal, order) => ({ goal, order, confidence: clamp01(goal.confidence) }))
    .sort((a, b) => b.confidence - a.confidence || a.order - b.order);

  for (const { goal, confidence } of ranked) {
    if (out.length >= max) break;
    const reason = clip(goal.reason ?? '', LIMITS.reason);
    const id = cleanText(goal.goalId ?? '').toLowerCase();

    let goalId = id && lookup.has(id) ? id : undefined;
    let label = '';
    if (!goalId) {
      label = customLabel(goal.label ?? '') || (SLUG.test(id) && id.length <= LIMITS.label ? labelFromSlug(id) : '');
      if (!label) continue;
      goalId = lookup.idForName?.(label);
    }

    const key = goalId ? `id:${goalId}` : `label:${nameKey(label)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(goalId ? { kind: 'taxonomy', goalId, confidence, reason } : { kind: 'custom', label, confidence, reason });
  }
  return out;
}

/** A lookup over a plain list of goals, as the function has them. */
export function lookupOf(goals: readonly { id: string; name: string }[]): TaxonomyLookup {
  const ids = new Set(goals.map((g) => g.id));
  const names = new Map<string, string>();
  for (const g of goals) if (!names.has(nameKey(g.name))) names.set(nameKey(g.name), g.id);
  return { has: (id) => ids.has(id), idForName: (name) => names.get(nameKey(name)) };
}
