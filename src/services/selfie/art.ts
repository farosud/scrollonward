/**
 * The bundled future-you art, by goal. The app stores the goal ids of the
 * generated pictures, not the pictures: asset numbers only mean something to
 * the build that made them, so they are looked up again here on every start.
 */
import { GOALS } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import type { GoalId } from '@/src/types';

/** Shown when none of the user's goals has future-you art yet. */
export const FUTURE_YOU_DEFAULT_GOALS: readonly GoalId[] = ['tango', 'paris', 'run', 'hike'];
export const MAX_FUTURE_YOU = 4;

export function hasFutureYouArt(goalId: GoalId): boolean {
  return GOALS.some((g) => g.id === goalId && !!g.fy);
}

export function futureYouArt(goalId: GoalId): number {
  return GOALS.find((g) => g.id === goalId)?.fy ?? Images.fy_tango;
}

/** The goals a set of pictures is made for: the user's own that have art, else the four samples. At most four. */
export function futureYouPicks(goalIds: readonly GoalId[]): GoalId[] {
  const own = goalIds.filter((id, i) => hasFutureYouArt(id) && goalIds.indexOf(id) === i);
  return (own.length ? own : [...FUTURE_YOU_DEFAULT_GOALS]).slice(0, MAX_FUTURE_YOU);
}
