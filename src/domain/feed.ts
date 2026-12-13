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
  /** Kilometres away. Left out when the source cannot say: never 0 as a stand-in. */
  km?: number;
  /** What `km` is measured from when that is not the user: the app knows a city, never a position. */
  kmFrom?: 'center';
  /** 1 to 5. Left out when the source has no rating. */
  rating?: number;
  /** How many reviews the rating rests on, when the source says. */
  ratingCount?: number;
  /** Where a live listing comes from. Absent for demo data. */
  provider?: 'google';
  perk: string;
  planTitle: string;
};

export type PlaceFacts = {
  /** "2.1 km", or "2.1 km from the center" for a live listing. */
  distance?: string;
  /** "2.1 km away", or "2.1 km from the center". */
  distanceLong?: string;
  /** "4.8 (demo)", or "4.6 (128)" for a live listing. */
  rating?: string;
  /** "4.8 rating (demo data)", or "4.6 rating on Google Maps, 128 reviews". */
  ratingLong?: string;
};

const known = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/**
 * The distance and rating labels of a place, written once for every card that
 * shows them. A fact the source did not give has no label, so the card leaves
 * it out. Demo places keep saying that they are demo data.
 */
export function placeFacts(place: Place | undefined): PlaceFacts {
  const out: PlaceFacts = {};
  if (!place) return out;
  const live = !!place.provider;
  if (known(place.km)) {
    const km = `${Math.max(0.1, Math.round(place.km * 10) / 10)} km`;
    out.distance = place.kmFrom === 'center' ? `${km} from the center` : km;
    out.distanceLong = place.kmFrom === 'center' ? out.distance : `${km} away`;
  }
  if (known(place.rating)) {
    const rating = live ? place.rating.toFixed(1) : String(place.rating);
    const count = known(place.ratingCount) ? Math.round(place.ratingCount) : 0;
    out.rating = live ? (count ? `${rating} (${count})` : rating) : `${rating} (demo)`;
    out.ratingLong = live
      ? `${rating} rating on Google Maps${count ? `, ${count} ${count === 1 ? 'review' : 'reviews'}` : ''}`
      : `${rating} rating (demo data)`;
  }
  return out;
}

/** "Near you · 2.1 km", or just "Near you" when the distance is not known. */
export function placeNearLabel(place: Place | undefined): string {
  const { distance } = placeFacts(place);
  return distance ? `Near you · ${distance}` : 'Near you';
}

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
