/** The shape of what the app stores, its defaults and its migrations. */
import { GOALS, TAXONOMY_TO_DEMO } from '@/src/data/goals';
import { APP_PHASES, ONBOARDING_STEPS } from '@/src/domain';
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
  SubscriptionStatus,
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
  selfieShots: number;
  selfieConsent: boolean;
  futureYouOn: boolean;
  futureYouReady: boolean;
  feel: ScrollFeel;
  moreOf: string[];
  tastes: string[];
  avoid: string[];
  remTime: string;
  remDays: number;
  notif: boolean;
  region: Region;
  selectedPlan: PlanId;
  subscription: SubscriptionStatus;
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
  feel: 'A mix of both',
  moreOf: ['Local classes', 'Beginner lessons'],
  tastes: ['Short clips', 'Lessons', 'Local places', 'Events'],
  avoid: ['Diet culture'],
  remTime: '21:00',
  remDays: 2,
  notif: true,
  region: 'US',
  selectedPlan: 'annual',
  subscription: { kind: 'none' },
  planItems: [{ id: 'p0', title: 'Book a beginner class, Thu 20:00', goal: 'tango', done: false }],
  saved: [],
  didIt: {},
  less: {},
};

/**
 * Turns whatever was stored into a full, valid state. Version 0 is the first
 * demo (one language as a string, a fixed city list). Fields with the wrong
 * type fall back to their default, so a half broken document still loads.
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
