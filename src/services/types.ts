/** The interfaces every outside service sits behind. Screens only see these. */
import type { CardType, Drop, DropInput, FeedPage, GoalId, LifeArea, Place } from '@/src/domain';
import type { FeedItem } from '@/src/data/feed';
import type { GoalId as DemoGoalId, PlanId, Region, SubscriptionStatus } from '@/src/types';

import type { BackendService } from './backend/service';
import type { AiGoalService } from './ai/types';
import type { PlanOffer } from './subscriptions';
import type { Unfurled } from './unfurl/parse';

export type IntentChip = { goalId: GoalId; /** 0 to 1. */ confidence: number };
export type IntentResult = {
  chips: IntentChip[];
  /** high: one clear goal. medium: pick from the chips. low: ask the user. */
  band: 'high' | 'medium' | 'low';
  question?: string;
  /** What the guess rests on, in words: `Dance tango: "tango" in the title.` */
  note?: string;
  /** Goals the AI named that the taxonomy does not have. Shown as a chip by name; the board cannot hold them yet. */
  custom?: { label: string; /** 0 to 1. */ confidence: number }[];
  /** Who guessed: the model, or the scorer on the device. */
  source?: 'ai' | 'local';
};

export interface IntentService {
  chipsForDrop(drop: Drop | DropInput, context?: { areas?: LifeArea[]; locale?: 'en' | 'es' }): Promise<IntentResult>;
}

export interface UnfurlService {
  unfurl(url: string): Promise<Unfurled>;
}

/** Opaque: pass back what the last page gave you. */
export type FeedCursor = string;

export type FeedRequest = {
  /** Demo ids, taxonomy ids or chip text. */
  goalIds: string[];
  cursor?: FeedCursor;
  limit?: number;
  /** False hides nearby places and events. */
  local?: boolean;
  /** Free typed city. Empty means the demo city. */
  city?: string;
  /** "en" or "es". */
  locale?: string;
  /** Only these card kinds: Explore browses one kind, or all the kinds worth browsing. */
  only?: CardType[];
};

/** The feed, backed by the content engine (src/engine). Endless: there is always a next cursor. */
export interface FeedContentService {
  feedPage(req: FeedRequest): Promise<{ items: FeedItem[]; nextCursor: FeedCursor }>;
}

/** The first demo sequence (numeric cursor). Kept as the engine service's last resort. */
export interface ContentService {
  /** Paged and endless: there is always a next cursor. */
  feedPage(req: { goalIds: DemoGoalId[]; cursor?: number; limit?: number; local?: boolean }): Promise<FeedPage | { items: FeedItem[]; nextCursor: number }>;
}

export interface PlacesService {
  nearby(req: { goalId: GoalId; city: string; limit?: number }): Promise<Place[]>;
}

export interface ImageGenService {
  futureYou(req: { goalIds: DemoGoalId[] }): Promise<{ goalId: DemoGoalId; image: number }[]>;
}

export interface PurchasesService {
  offerings(region: Region): { packages: PlanOffer[]; winback: PlanOffer };
  purchase(plan: PlanId, region: Region): Promise<SubscriptionStatus>;
  restore(): Promise<SubscriptionStatus | null>;
}

export interface AnalyticsService {
  track(event: string, props?: Record<string, string | number | boolean>): void;
}

export type Services = {
  /** Goal guessing, card copy and tips: Gemini behind the `ai` Edge Function when it is on, the local scorer and mocks otherwise. */
  ai: AiGoalService;
  intent: IntentService;
  unfurl: UnfurlService;
  content: FeedContentService;
  places: PlacesService;
  imageGen: ImageGenService;
  purchases: PurchasesService;
  analytics: AnalyticsService;
  /** Account and sync (Supabase). A local-only no-op when not configured. */
  backend: BackendService;
};

export type { BackendService };
