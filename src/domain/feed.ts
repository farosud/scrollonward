import type { GoalId } from './goal';
import type { ImageSource } from './media';

/** The card kinds the feed renders. */
export type CardType =
  | 'lesson'
  | 'tidbit'
  | 'tip'
  | 'school'
  | 'event'
  | 'nudge'
  | 'creator'
  | 'recap'
  | 'future'
  | 'adjacent';

export const CARD_TYPES: readonly CardType[] = [
  'lesson',
  'tidbit',
  'tip',
  'school',
  'event',
  'nudge',
  'creator',
  'recap',
  'future',
  'adjacent',
];

export type TipDetail = { title: string; detail: string };

/** A nearby school, studio or club. */
export type Place = {
  name: string;
  what: string;
  when: string;
  where: string;
  km: number;
  rating: number;
  perk: string;
  planTitle: string;
};

export type LocalEvent = {
  title: string;
  /** Short weekday for the date tile, e.g. FRI. */
  day: string;
  time: string;
  when: string;
  where: string;
  note: string;
  price: string;
  planTitle: string;
  remind: string;
};

export type Clip = { title: string; img: ImageSource; minutes: number };

export type CardProgress = { done: number; total: number; milestone: string };

/** What every card has, whatever its kind. */
type CardBase = {
  id: string;
  /** Position in the feed it was made for. */
  index: number;
  goal: GoalId;
  title: string;
  body: string;
  img: ImageSource;
  meta: string;
  /** Small uppercase label, e.g. TANGO LESSON. */
  kicker: string;
  /** What the card becomes when it is added to the weekly plan. */
  planTitle: string;
  /** Short lines for the detail view. */
  takeaways: string[];
};

export type LessonCard = CardBase & {
  type: 'lesson';
  creator: string;
  minutes: number;
  course: string;
};

export type TidbitCard = CardBase & { type: 'tidbit'; source: string };

export type TipCard = CardBase & {
  type: 'tip';
  creator: string;
  tips: string[];
  tipDetails: TipDetail[];
};

export type SchoolCard = CardBase & { type: 'school'; place: Place };

export type EventCard = CardBase & { type: 'event'; event: LocalEvent };

export type NudgeCard = CardBase & { type: 'nudge'; progress: CardProgress };

export type CreatorCard = CardBase & { type: 'creator'; creator: string; clips: Clip[] };

export type RecapCard = CardBase & { type: 'recap' };

export type FutureCard = CardBase & { type: 'future' };

/** The divider between goals: "Next up", with a goal to move to. */
export type AdjacentCard = CardBase & {
  type: 'adjacent';
  next: GoalId;
  creator: string;
  clips: Clip[];
};

type AnyCard =
  | LessonCard
  | TidbitCard
  | TipCard
  | SchoolCard
  | EventCard
  | NudgeCard
  | CreatorCard
  | RecapCard
  | FutureCard
  | AdjacentCard;

type KeysOfUnion<U> = U extends unknown ? keyof U : never;

/**
 * Lets `card.place` be read on any card (it is `undefined` unless the card is
 * a school), while `card.type` still narrows to the exact kind.
 */
type Readable<U> = U extends unknown
  ? U & Partial<Record<Exclude<KeysOfUnion<AnyCard>, keyof U>, undefined>>
  : never;

/** One card in the feed. A union, discriminated by `type`. */
export type FeedCard = Readable<AnyCard>;

export type FeedCardOf<T extends CardType> = Extract<FeedCard, { type: T }>;

/** Cards about somewhere to go: they open the "add to plan" sheet with a reminder. */
export function isLocalCard(card: FeedCard): card is FeedCardOf<'school'> | FeedCardOf<'event'> {
  return card.type === 'school' || card.type === 'event';
}

/** The goal a card helps: for a divider that is the goal it points at. */
export function cardPlanGoal(card: FeedCard): GoalId {
  return card.type === 'adjacent' ? card.next : card.goal;
}

/** The line shown when a card is saved: a tidbit is its sentence, not "Did you know?". */
export function cardSaveTitle(card: FeedCard): string {
  return card.type === 'tidbit' ? card.body : card.title;
}

/** One page of the feed. `nextCursor` is always set: the feed never ends. */
export type FeedPage = {
  items: FeedCard[];
  nextCursor: number;
};
