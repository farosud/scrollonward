/**
 * From a guess over the whole taxonomy to what the board can hold today: the
 * ten demo goals that have art and content (see TAXONOMY_TO_DEMO).
 */
import { TAXONOMY_TO_DEMO, demoGoalsFor } from '@/src/data/goals';
import type { GoalId as DemoGoalId } from '@/src/types';

/** A runner-up may stand in for a leading goal the demo cannot show only when it is nearly as likely. */
const STAND_IN_RATIO = 0.75;

export type DemoPick = {
  /** Demo goal ids, best first, without repeats. Empty when nothing maps. */
  goalIds: DemoGoalId[];
  /** The taxonomy goal that led the guess but has no demo goal behind it yet. */
  unmapped?: string;
};

/**
 * `ranked` is best first with any comparable weight (score or confidence).
 * "Learn guitar" must never come back as some other goal just because that
 * one has pictures: if the leader does not map, a weaker goal that does is
 * only offered when it was close.
 */
export function demoPick(ranked: { goalId: string; weight: number }[]): DemoPick {
  const lead = ranked[0];
  if (!lead) return { goalIds: [] };
  if (TAXONOMY_TO_DEMO[lead.goalId]) return { goalIds: demoGoalsFor(ranked.map((r) => r.goalId)) };
  const close = ranked.filter((r) => r.weight >= STAND_IN_RATIO * lead.weight).map((r) => r.goalId);
  return { goalIds: demoGoalsFor(close), unmapped: lead.goalId };
}
