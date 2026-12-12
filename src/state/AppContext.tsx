import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { ONBOARDING_STEPS } from '@/src/data/onboarding';
import { mockAi } from '@/src/services/ai';
import { mockImages } from '@/src/services/images';
import { mockSubscriptions } from '@/src/services/subscriptions';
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

const STORAGE_KEY = 'scrollonward.demo.v1';

type Persisted = {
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

type AppContextValue = Persisted & {
  /** Primary language: first of `languages`. Kept for callers that want one. */
  language: string;
  hydrated: boolean;
  toast: string;
  showToast: (msg: string) => void;
  setPhase: (p: AppPhase) => void;
  setOnboardingStep: (s: OnboardingStep) => void;
  nextOnboarding: () => void;
  backOnboarding: () => void;
  setName: (v: string) => void;
  setAgeRange: (v: string) => void;
  setCity: (v: string) => void;
  /** Replaces the selection with a single language. */
  setLanguage: (v: string) => void;
  toggleLanguage: (v: string) => void;
  toggleArea: (a: LifeArea) => void;
  addGoal: (id: GoalId, kind?: BoardItem['kind']) => void;
  removeGoal: (id: GoalId) => void;
  setWin: (v: string) => void;
  setWhy: (v: string) => void;
  setLocalCards: (v: boolean) => void;
  setSelfieShots: (n: number | ((n: number) => number)) => void;
  setSelfieConsent: (v: boolean) => void;
  setFutureYouOn: (v: boolean) => void;
  setFutureYouReady: (v: boolean) => void;
  setFeel: (v: ScrollFeel) => void;
  toggleMoreOf: (v: string) => void;
  toggleTaste: (v: string) => void;
  toggleAvoid: (v: string) => void;
  setRemTime: (v: string) => void;
  setRemDays: (v: number) => void;
  setNotif: (v: boolean) => void;
  setRegion: (v: Region) => void;
  setSelectedPlan: (v: PlanId) => void;
  setSubscription: (v: SubscriptionStatus) => void;
  setPlanItems: (v: PlanItem[] | ((p: PlanItem[]) => PlanItem[])) => void;
  toggleSave: (item: SavedItem) => void;
  isSaved: (id: string) => boolean;
  addToPlan: (item: PlanItem) => void;
  inPlan: (id: string) => boolean;
  markDidIt: (id: string) => void;
  markLess: (id: string) => void;
  resetDemo: () => void;
  services: {
    ai: typeof mockAi;
    subscriptions: typeof mockSubscriptions;
    images: typeof mockImages;
  };
};

const defaults: Persisted = {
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
  planItems: [
    {
      id: 'p0',
      title: 'Book a beginner class, Thu 20:00',
      goal: 'tango',
      done: false,
    },
  ],
  saved: [],
  didIt: {},
  less: {},
};

const AppContext = createContext<AppContextValue | null>(null);

function toggleIn(arr: string[], v: string): string[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

/** Upgrades state saved before languages became a list and city became free text. */
function migrate(raw: unknown): Partial<Persisted> {
  const { language, ...rest } = (raw ?? {}) as Partial<Persisted> & { language?: unknown };
  if (!Array.isArray(rest.languages)) {
    if (typeof language === 'string' && language) rest.languages = [language];
    else delete rest.languages;
  }
  // 'Other' was a chip in the old fixed city list, not a place.
  if (typeof rest.city !== 'string' || rest.city === 'Other') delete rest.city;
  return rest;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Persisted>(defaults);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw && !cancelled) {
          const parsed = migrate(JSON.parse(raw));
          setState((s) => ({ ...s, ...parsed, phase: parsed.phase ?? 'splash' }));
        }
      } catch {
        // ignore corrupt storage
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
  }, [state, hydrated]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 1800);
  }, []);

  const patch = useCallback((partial: Partial<Persisted>) => {
    setState((s) => ({ ...s, ...partial }));
  }, []);

  const nextOnboarding = useCallback(() => {
    setState((s) => {
      const idx = ONBOARDING_STEPS.indexOf(s.onboardingStep);
      if (idx < ONBOARDING_STEPS.length - 1) {
        return { ...s, onboardingStep: ONBOARDING_STEPS[idx + 1] };
      }
      return { ...s, phase: 'paywall' };
    });
  }, []);

  const backOnboarding = useCallback(() => {
    setState((s) => {
      const idx = ONBOARDING_STEPS.indexOf(s.onboardingStep);
      if (idx > 0) {
        return { ...s, onboardingStep: ONBOARDING_STEPS[idx - 1] };
      }
      return { ...s, phase: 'splash' };
    });
  }, []);

  const addGoal = useCallback((id: GoalId, kind: BoardItem['kind'] = 'photo') => {
    setState((s) => {
      if (s.goalIds.includes(id)) return s;
      const item: BoardItem = {
        id: `b-${id}-${Date.now()}`,
        goalId: id,
        kind,
        label: id,
        image: 0,
        createdAt: Date.now(),
      };
      return {
        ...s,
        goalIds: [...s.goalIds, id],
        board: [...s.board, item],
      };
    });
  }, []);

  const removeGoal = useCallback((id: GoalId) => {
    setState((s) => ({
      ...s,
      goalIds: s.goalIds.filter((g) => g !== id),
      board: s.board.filter((b) => b.goalId !== id),
    }));
  }, []);

  const resetDemo = useCallback(() => {
    setState({ ...defaults, phase: 'splash' });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
    showToast('Demo reset');
  }, [showToast]);

  const value = useMemo<AppContextValue>(
    () => ({
      ...state,
      language: state.languages[0] ?? 'English',
      hydrated,
      toast,
      showToast,
      setPhase: (p) => patch({ phase: p }),
      setOnboardingStep: (s) => patch({ onboardingStep: s }),
      nextOnboarding,
      backOnboarding,
      setName: (v) => patch({ name: v }),
      setAgeRange: (v) => patch({ ageRange: v }),
      setCity: (v) => patch({ city: v }),
      setLanguage: (v) => patch({ languages: [v] }),
      toggleLanguage: (v) =>
        setState((s) => ({ ...s, languages: toggleIn(s.languages, v) })),
      toggleArea: (a) =>
        setState((s) => {
          const on = s.areas.includes(a);
          if (on) return { ...s, areas: s.areas.filter((x) => x !== a) };
          if (s.areas.length >= 6) return s;
          return { ...s, areas: [...s.areas, a] };
        }),
      addGoal,
      removeGoal,
      setWin: (v) => patch({ win: v }),
      setWhy: (v) => patch({ why: v }),
      setLocalCards: (v) => patch({ localCards: v }),
      setSelfieShots: (n) =>
        setState((s) => ({
          ...s,
          selfieShots: typeof n === 'function' ? n(s.selfieShots) : n,
        })),
      setSelfieConsent: (v) => patch({ selfieConsent: v }),
      setFutureYouOn: (v) => patch({ futureYouOn: v }),
      setFutureYouReady: (v) => patch({ futureYouReady: v }),
      setFeel: (v) => patch({ feel: v }),
      toggleMoreOf: (v) => setState((s) => ({ ...s, moreOf: toggleIn(s.moreOf, v) })),
      toggleTaste: (v) => setState((s) => ({ ...s, tastes: toggleIn(s.tastes, v) })),
      toggleAvoid: (v) => setState((s) => ({ ...s, avoid: toggleIn(s.avoid, v) })),
      setRemTime: (v) => patch({ remTime: v }),
      setRemDays: (v) => patch({ remDays: v }),
      setNotif: (v) => patch({ notif: v }),
      setRegion: (v) => patch({ region: v }),
      setSelectedPlan: (v) => patch({ selectedPlan: v }),
      setSubscription: (v) => patch({ subscription: v }),
      setPlanItems: (v) =>
        setState((s) => ({
          ...s,
          planItems: typeof v === 'function' ? v(s.planItems) : v,
        })),
      toggleSave: (item) =>
        setState((s) => {
          const exists = s.saved.some((x) => x.id === item.id);
          return {
            ...s,
            saved: exists ? s.saved.filter((x) => x.id !== item.id) : [item, ...s.saved],
          };
        }),
      isSaved: (id) => state.saved.some((x) => x.id === id),
      addToPlan: (item) =>
        setState((s) => {
          if (s.planItems.some((p) => p.id === item.id)) return s;
          return { ...s, planItems: [...s.planItems, item] };
        }),
      inPlan: (id) => state.planItems.some((p) => p.id === id),
      markDidIt: (id) =>
        setState((s) => ({ ...s, didIt: { ...s.didIt, [id]: true } })),
      markLess: (id) =>
        setState((s) => ({ ...s, less: { ...s.less, [id]: true } })),
      resetDemo,
      services: {
        ai: mockAi,
        subscriptions: mockSubscriptions,
        images: mockImages,
      },
    }),
    [
      state,
      hydrated,
      toast,
      showToast,
      patch,
      nextOnboarding,
      backOnboarding,
      addGoal,
      removeGoal,
      resetDemo,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
