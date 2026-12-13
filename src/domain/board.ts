import type { DropKind, Stamp } from './drop';
import type { GoalId } from './goal';

/** One tile on the board: a goal, and how it got there. */
export type BoardItem = {
  id: string;
  goalId: GoalId;
  /** How the goal arrived. Suggestions tapped from "you might love" count as photos. */
  kind: DropKind;
  /** The drop that put it there, when there was one. */
  dropId?: string;
  createdAt: number;
};

export type Board = {
  items: BoardItem[];
};

export function emptyBoard(): Board {
  return { items: [] };
}

/** The board's goals, in the order they landed. */
export function boardGoalIds(board: Board): GoalId[] {
  const out: GoalId[] = [];
  for (const item of board.items) {
    if (!out.includes(item.goalId)) out.push(item.goalId);
  }
  return out;
}

export function hasGoal(board: Board, goalId: GoalId): boolean {
  return board.items.some((item) => item.goalId === goalId);
}

/** Adds a tile for a goal. A goal sits on the board once: adding it again changes nothing. */
export function addGoalToBoard(
  board: Board,
  goalId: GoalId,
  stamp: Stamp,
  from: { kind?: DropKind; dropId?: string } = {},
): Board {
  if (hasGoal(board, goalId)) return board;
  const item: BoardItem = {
    id: stamp.id,
    goalId,
    kind: from.kind ?? 'photo',
    createdAt: stamp.now,
  };
  if (from.dropId) item.dropId = from.dropId;
  return { items: [...board.items, item] };
}

export function removeGoalFromBoard(board: Board, goalId: GoalId): Board {
  if (!hasGoal(board, goalId)) return board;
  return { items: board.items.filter((item) => item.goalId !== goalId) };
}
