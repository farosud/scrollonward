/**
 * The content layer: where feed cards come from.
 *
 * A `SourceAdapter` turns "this goal, this city, this page" into plain
 * `ContentItem`s. Adapters know nothing about React, bundled art or the feed
 * order: the engine (src/engine) mixes, dedupes and paginates what they give.
 */
import type { CardProgress, CardType, GoalArea, LocalEvent, Place, TipDetail } from '@/src/domain';
import type { GoalId as DemoGoalId } from '@/src/types';

/** The 10 demo goals with hand written content and art. */
export type CatalogKey = DemoGoalId;

/** A goal as the content layer sees it: a taxonomy goal, a demo goal or free text. */
export type GoalInfo = {
  /** What the caller passed in: "tango", "dance-tango" or "dance tango". */
  ref: string;
  /** Stable slug used in content keys: the taxonomy id when there is one. */
  id: string;
  name: string;
  nameEs: string;
  /** One or two words for labels: "Tango". */
  short: string;
  area: GoalArea;
  /** True when the goal has a local side: classes, clubs, events. */
  local: boolean;
  /** Set when one of the 10 demo catalogs covers this goal. */
  catalog?: CatalogKey;
};

export type CityId = 'mendoza' | 'buenos-aires' | 'other';

/** City level only: the app never stores coordinates. */
export type CityInfo = { id: CityId; label: string };

export type Locale = 'en' | 'es';

export type SourceKind = 'lessons' | 'places' | 'events' | 'text';

/** The card kinds sources can provide. The engine adds the rest (nudges, recaps, dividers). */
export type SourceType = Extract<CardType, 'lesson' | 'tidbit' | 'tip' | 'school' | 'event'>;

export type ContentClip = { title: string; minutes: number };

/** A dated event: the feed's `LocalEvent` plus when it starts (epoch ms). */
export type DatedEvent = LocalEvent & { startsAt: number };

/** One piece of content, before it gets a place in the feed and a picture. */
export type ContentItem = {
  /** Stable and unique per piece of content: the same video always has the same key. */
  key: string;
  /** The adapter it came from. */
  source: string;
  type: CardType;
  /** `GoalInfo.ref` of the goal it helps. */
  goal: string;
  title: string;
  body: string;
  meta: string;
  kicker: string;
  planTitle: string;
  takeaways: string[];
  url?: string;
  imageUrl?: string;
  creator?: string;
  minutes?: number;
  course?: string;
  /** Tidbits: where the fact comes from. */
  sourceNote?: string;
  tips?: TipDetail[];
  place?: Place;
  event?: DatedEvent;
  progress?: CardProgress;
  clips?: ContentClip[];
  /** Dividers: the `GoalInfo.ref` of the goal they point at. */
  next?: string;
};

export type SourceRequest = {
  goal: GoalInfo;
  /** Opaque, from the previous result. Absent for the first page. */
  cursor?: string;
  limit?: number;
  locale: Locale;
  city: CityInfo;
  /** Epoch ms. Passed in, never read from the system clock, so results are repeatable. */
  now: number;
};

export type SourceResult = {
  items: ContentItem[];
  /** Pass back for the next page. */
  cursor?: string;
  /** True when there is nothing after this page. */
  exhausted: boolean;
};

/**
 * AI text for the feed, when AI is on (src/services/ai/feedText.ts).
 *
 * Every method answers at once, from memory, or not at all: when it has
 * nothing yet it asks in the background and says "nothing", so the feed is
 * dealt with the mock text now and picks the AI text up on a later page.
 * Nothing here returns a promise, on purpose: the feed must never wait.
 */
export interface FeedTextSource {
  /** AI tips for a goal, if they are already here. Otherwise asks once per goal and language, and returns undefined. */
  tips(goal: GoalInfo, locale: Locale): TipDetail[] | undefined;
  /**
   * AI copy for one card, if it is already here. Otherwise, when `mayAsk`, asks
   * once for that card and says so in `asked` (callers allow a few per page).
   */
  copy(goal: GoalInfo, item: Pick<ContentItem, 'type' | 'title' | 'body'>, locale: Locale, mayAsk: boolean): { text?: { title: string; body: string }; asked: boolean };
}

export interface SourceAdapter {
  /** "youtube", "places", "events", "tips". */
  id: string;
  kind: SourceKind;
  /** live: a real API (with a mock behind it). mock, curated and generated never touch the network. */
  mode: 'live' | 'mock' | 'curated' | 'generated';
  /** The card kinds this source can return. */
  types: readonly SourceType[];
  /** Never throws for a live adapter built with `failSoft`. */
  fetch(req: SourceRequest): Promise<SourceResult>;
}
