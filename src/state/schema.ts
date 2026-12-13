/** The shape of what the app stores, its defaults and its migrations. */
import { GOALS, TAXONOMY_TO_DEMO } from '@/src/data/goals';
import { APP_PHASES, ONBOARDING_STEPS, NO_SUBSCRIPTION, isSubscriptionState, planPeriodDays, type SubscriptionState } from '@/src/domain';
import type {
  AppPhase,
  BoardItem,
  GoalId,
  LifeArea,
  OnboardingStep,
  PlanId,
  PlanItem,
  Region,
  SavedItem,
  ScrollFeel,
} from '@/src/types';

export type Persisted = {
  phase: AppPhase;
  onboardingStep: OnboardingStep;
  name: string;
  ageRange: string;
  /** Free typed city (city level only, never GPS). Empty until the user types it. */
  city: string;
  /** Languages the user wants content in. At least one once onboarding is done. */
  languages: string[];
  areas: LifeArea[];
  board: BoardItem[];
  goalIds: GoalId[];
  win: string;
  why: string;
  localCards: boolean;
  /** How many selfie photos the user has added. The photos themselves are never stored here. */
  selfieShots: number;
  selfieConsent: boolean;
  /** Show future-you tiles and cards. A preference: it outlives the pictures. */
  futureYouOn: boolean;
  futureYouReady: boolean;
  /** The goals the future-you pictures were made for. Ids, not images: asset numbers only fit one build. */
  futureYouGoals: GoalId[];
  feel: ScrollFeel;
  moreOf: string[];
  tastes: string[];
  avoid: string[];
  remTime: string;
  remDays: number;
  notif: boolean;
  region: Region;
  selectedPlan: PlanId;
  /**
   * The app's own copy of the entitlement. The store (the purchases service) is
   * the source of truth and refreshes it; this copy is what the screens read,
   * so a cold start with no network still shows the right plan.
   */
  subscription: SubscriptionState;
  planItems: PlanItem[];
  saved: SavedItem[];
  didIt: Record<string, boolean>;
  less: Record<string, boolean>;
};

export const defaults: Persisted = {
  phase: 'splash',
  onboardingStep: 'welcome',
  name: 'Emi',
  ageRange: '25 to 34',
  city: '',
  languages: ['English'],
  areas: ['Hobbies', 'Travel', 'Health'],
  board: [],
  goalIds: [],
  win: 'Dance a full tanda at a milonga',
  why: 'I want to feel at home in my own city',
  localCards: true,
  selfieShots: 0,
  selfieConsent: false,
  futureYouOn: true,
  futureYouReady: false,
  futureYouGoals: [],
  feel: 'A mix of both',
  moreOf: ['Local classes', 'Beginner lessons'],
  tastes: ['Short clips', 'Lessons', 'Local places', 'Events'],
  avoid: ['Diet culture'],
  remTime: '21:00',
  remDays: 2,
  notif: true,
  region: 'US',
  selectedPlan: 'annual',
  subscription: NO_SUBSCRIPTION,
  planItems: [{ id: 'p0', title: 'Book a beginner class, Thu 20:00', goal: 'tango', done: false }],
  saved: [],
  didIt: {},
  less: {},
};

/** The future-you pictures every build before version 2 showed, whatever the goals. */
const LEGACY_FUTURE_YOU: GoalId[] = ['tango', 'paris', 'run', 'hike'];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_MS = 86_400_000;

/** "Dec 20, 2026", as versions 0 and 1 wrote dates: noon that day, local time. Null when it is not that. */
function legacyDay(value: unknown): number | null {
  const m = typeof value === 'string' ? /^\s*([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})\s*$/.exec(value) : null;
  if (!m) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase());
  const day = Number(m[2]);
  if (month < 0 || day < 1 || day > 31) return null;
  const at = new Date(Number(m[3]), month, day, 12).getTime();
  return Number.isFinite(at) ? at : null;
}

/**
 * The stored subscription as a `SubscriptionState`. Versions 0 and 1 kept
 * `{ kind: 'trial', plan, endsAt: 'Dec 20, 2026' }` or `{ kind: 'active', plan,
 * renewsAt }`; those are converted (the start is worked back from the end: the
 * trials were 7 days, 3 on the monthly plan). Anything unreadable is "none".
 */
export function migrateSubscription(stored: unknown): SubscriptionState {
  if (isSubscriptionState(stored)) return stored;
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return NO_SUBSCRIPTION;
  const old = stored as { kind?: unknown; plan?: unknown; endsAt?: unknown; renewsAt?: unknown };
  const planId = old.plan === 'annual' || old.plan === 'monthly' || old.plan === 'winback' ? old.plan : null;
  if (!planId) return NO_SUBSCRIPTION;
  const iso = (ms: number) => new Date(ms).toISOString();
  if (old.kind === 'trial') {
    const end = legacyDay(old.endsAt);
    if (end === null) return NO_SUBSCRIPTION;
    return { status: 'trial', planId, startedAt: iso(end - (planId === 'monthly' ? 3 : 7) * DAY_MS), trialEndsAt: iso(end) };
  }
  if (old.kind === 'active') {
    const renews = legacyDay(old.renewsAt);
    if (renews === null) return NO_SUBSCRIPTION;
    return { status: 'active', planId, startedAt: iso(renews - planPeriodDays(planId) * DAY_MS), renewsAt: iso(renews) };
  }
  return NO_SUBSCRIPTION;
}

/**
 * Turns whatever was stored into a full, valid state. Version 0 is the first
 * demo (one language as a string, a fixed city list). Version 1 kept the
 * subscription as `{ kind, plan, endsAt }` with dates as display text and had
 * no `futureYouGoals`; version 2 keeps the domain's `SubscriptionState`. Fields
 * with the wrong type fall back to their default, so a half broken document
 * still loads.
 */
export function migrate(stored: unknown, fromVersion: number): Persisted {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return { ...defaults };
  const { language, ...raw } = stored as Record<string, unknown>;
  if (fromVersion < 1) {
    if (!Array.isArray(raw.languages) && typeof language === 'string' && language) raw.languages = [language];
    // 'Other' was a chip in the old fixed city list, not a place.
    if (raw.city === 'Other') delete raw.city;
  }
  const out = { ...defaults } as Record<string, unknown>;
  for (const key of Object.keys(defaults) as (keyof Persisted)[]) {
    const value = raw[key];
    const want = defaults[key];
    if (value === undefined || value === null) continue;
    if (Array.isArray(want) ? Array.isArray(value) : typeof value === typeof want && !Array.isArray(value)) {
      out[key] = value;
    }
  }
  const state = out as Persisted;
  if (!APP_PHASES.includes(state.phase)) state.phase = defaults.phase;
  if (!ONBOARDING_STEPS.includes(state.onboardingStep)) state.onboardingStep = defaults.onboardingStep;
  state.languages = state.languages.filter((l) => typeof l === 'string');
  state.goalIds = boardGoals(state.goalIds);
  state.board = state.board.filter((b) => !!b && state.goalIds.includes(b.goalId));
  // Whatever the version: an old shape (or one synced from an old build) is converted, garbage is "none".
  state.subscription = migrateSubscription(raw.subscription);
  state.selfieShots = Math.max(0, Math.min(4, Math.round(state.selfieShots) || 0));
  state.futureYouGoals = boardGoals(state.futureYouGoals).slice(0, 4);
  if (!state.futureYouReady) state.futureYouGoals = [];
  // Pictures made before the goals were stored (or pulled from a device that does not store them) were these four.
  else if (!state.futureYouGoals.length) state.futureYouGoals = [...LEGACY_FUTURE_YOU];
  return state;
}

/**
 * The goals a stored board may hold: the demo goals the screens can draw. These
 * ids go straight to the feed and Explore, so a taxonomy id from another build
 * becomes its demo goal, and anything else (a retired id, a broken entry) is
 * dropped instead of turning into an unnamed chip or a feed about nothing.
 */
function boardGoals(stored: unknown[]): GoalId[] {
  const out: GoalId[] = [];
  for (const raw of stored) {
    if (typeof raw !== 'string') continue;
    const mapped = Object.prototype.hasOwnProperty.call(TAXONOMY_TO_DEMO, raw) ? TAXONOMY_TO_DEMO[raw] : undefined;
    const id = GOALS.find((g) => g.id === raw)?.id ?? mapped;
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}
