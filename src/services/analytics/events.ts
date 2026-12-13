/**
 * The event catalogue: every product event the app may send, with its props.
 * `capture` is typed against this map, so a misspelled event or a prop that is
 * not listed here does not compile.
 *
 * Rules for a new event:
 *   - snake_case name, past tense for something that happened.
 *   - Props are flat and are string, number or boolean. No objects, no lists.
 *   - NO personal data, ever: nothing the user typed (goal text, their "why",
 *     a name, an email, a city), no URL of a drop, no photo, no token, no id
 *     of a person. Ids of goals are taxonomy or demo slugs ("tango"), which
 *     say nothing about who the user is. If in doubt, leave it out.
 *   - Add the name to `LISTED` below too (the compiler insists).
 *
 * Notes on a few events:
 *   - `trial_started` is sent when a purchase begins a free trial, and
 *     `purchase_completed` after every purchase that went through (a trial
 *     included: the store transaction is complete, at a price of 0 today).
 *   - `card_liked` is the feed's positive signal. The feed has no like button:
 *     it is the "Did it" action.
 *   - `feed_card_seen` is sent once per card per run of the app, when the card
 *     becomes the one on screen.
 */
import type { CardType, DropKind, OnboardingStep, PlanId, Region } from '@/src/types';

export type FlatProps = Record<string, string | number | boolean>;

type NoProps = Record<string, never>;
type Band = 'high' | 'medium' | 'low';
/** Who read the drop: the model, the scorer on the device, or a fixture (the sample photo). */
type GuessSource = 'ai' | 'local' | 'mock';
type PaywallMode = 'paywall' | 'winback';
type CardProps = { card_kind: CardType; goal_id: string; surface: 'feed' | 'explore' };
type SelfieWhere = 'onboarding' | 'profile';

/** Fails to compile if an event's props are not flat primitives. */
type Catalogue<T extends Record<string, FlatProps>> = T;

export type AnalyticsEvents = Catalogue<{
  // Onboarding
  onboarding_step_viewed: { step: OnboardingStep; index: number };
  onboarding_step_completed: { step: OnboardingStep };
  onboarding_step_skipped: { step: OnboardingStep };
  onboarding_completed: NoProps;

  // Drops and goals
  link_unfurled: { provider: string; source: 'oembed' | 'opengraph' | 'fallback' | 'mock'; quality: 'rich' | 'fallback'; band: Band; guess_source: GuessSource };
  goal_added: { source: DropKind; goal_id: string; band: Band; guess_source: GuessSource };

  // Paywall and purchases
  paywall_shown: { mode: PaywallMode; source: 'onboarding' | 'gate' | 'profile'; region: Region };
  paywall_closed: { mode: PaywallMode };
  plan_selected: { plan: PlanId };
  trial_started: { plan: PlanId; trial_days: number; region: Region; price: number };
  purchase_completed: { plan: PlanId; region: Region; price: number; currency: string };
  purchase_failed: { plan: PlanId; code: 'network' | 'store_problem' | 'already_purchased' | 'unknown' };
  purchase_cancelled: { plan: PlanId };
  restore_started: NoProps;
  restore_completed: { restored: boolean };
  gate_shown: { feature: 'feed' | 'plan' };

  // Feed and Explore
  feed_card_seen: { card_kind: CardType; goal_id: string; position: number };
  card_saved: CardProps;
  card_unsaved: CardProps;
  card_liked: CardProps;
  card_planned: CardProps;
  card_less: CardProps;

  // Selfie and future you
  selfie_started: NoProps;
  selfie_photo_added: { source: 'camera' | 'library' };
  selfie_generated: { goal_count: number; attempt: number; duration_ms: number };
  selfie_failed: { code: 'no_face' | 'too_few_photos' | 'moderation' | 'rate_limited' | 'network' | 'unknown'; attempt: number };
  selfie_skipped: { where: SelfieWhere };
  selfie_deleted: NoProps;
}>;

export type EventName = keyof AnalyticsEvents;

/** `capture('onboarding_completed')` takes no props; `capture('plan_selected', { plan })` must have them. */
export type CaptureArgs<E extends EventName> = AnalyticsEvents[E] extends NoProps ? [props?: NoProps] : [props: AnalyticsEvents[E]];

const LISTED: Record<EventName, true> = {
  onboarding_step_viewed: true,
  onboarding_step_completed: true,
  onboarding_step_skipped: true,
  onboarding_completed: true,
  link_unfurled: true,
  goal_added: true,
  paywall_shown: true,
  paywall_closed: true,
  plan_selected: true,
  trial_started: true,
  purchase_completed: true,
  purchase_failed: true,
  purchase_cancelled: true,
  restore_started: true,
  restore_completed: true,
  gate_shown: true,
  feed_card_seen: true,
  card_saved: true,
  card_unsaved: true,
  card_liked: true,
  card_planned: true,
  card_less: true,
  selfie_started: true,
  selfie_photo_added: true,
  selfie_generated: true,
  selfie_failed: true,
  selfie_skipped: true,
  selfie_deleted: true,
};

/** Every event name, at run time. */
export const EVENT_NAMES = Object.keys(LISTED) as EventName[];

/** What `identify` may say about a user: a handful of coarse buckets, nothing that singles a person out. */
export type AnalyticsTraits = {
  region?: Region;
  locale?: 'en' | 'es';
  plan_status?: 'none' | 'trial' | 'active' | 'expired';
  goal_count?: GoalBucket;
};

export type GoalBucket = '0' | '1' | '2-3' | '4-6' | '7+';

export function goalBucket(count: number): GoalBucket {
  if (!(count > 0)) return '0';
  if (count === 1) return '1';
  if (count <= 3) return '2-3';
  return count <= 6 ? '4-6' : '7+';
}
