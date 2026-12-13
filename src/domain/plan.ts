import type { CardType } from './feed';
import type { GoalId } from './goal';
import type { ImageRef } from './media';

/** One small step in this week's plan. */
export type PlanItem = {
  id: string;
  title: string;
  goal: GoalId;
  done: boolean;
};

export function addPlanItem(items: PlanItem[], item: PlanItem): PlanItem[] {
  return items.some((p) => p.id === item.id) ? items : [...items, item];
}

export function togglePlanItem(items: PlanItem[], id: string): PlanItem[] {
  return items.map((p) => (p.id === id ? { ...p, done: !p.done } : p));
}

export function removePlanItem(items: PlanItem[], id: string): PlanItem[] {
  return items.filter((p) => p.id !== id);
}

export function planProgress(items: PlanItem[]): { done: number; total: number; pct: number } {
  const done = items.filter((p) => p.done).length;
  const total = items.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

/** A feed card the user kept for later. */
export type SavedItem = {
  id: string;
  title: string;
  goal: GoalId;
  type: CardType;
  image: ImageRef;
};

/** Saves a card, or removes it if it was saved already. Newest first. */
export function toggleSaved(saved: SavedItem[], item: SavedItem): SavedItem[] {
  return saved.some((s) => s.id === item.id)
    ? saved.filter((s) => s.id !== item.id)
    : [item, ...saved];
}
