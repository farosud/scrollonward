import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';

import { ONBOARDING_STEPS } from '@/src/data/onboarding';
import { canUse, resolveSubscription, type Feature, type SubscriptionState } from '@/src/domain';
import { defaults, migrate, type Persisted } from '@/src/state/schema';
import { clearState, createWriter, loadState } from '@/src/state/storage';
import { mockAi } from '@/src/services/ai';
import { clearAnonymousId, getAnonymousId, traitsFor } from '@/src/services/analytics/identity';
import { identifyUser, resetAnalytics } from '@/src/services/analytics/track';
import { subscriptionFromCustomerInfo } from '@/src/services/purchases/entitlement';
import type { CustomerInfo } from '@/src/services/purchases/types';
import { getServices } from '@/src/services/registry';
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

type AppContextValue = Persisted & {
  /** Primary language: first of `languages`. Kept for callers that want one. */
  language: string;
  hydrated: boolean;
  /** Plus is on: a trial or an active plan. Screens gate with `can`, not with this. */
  isPro: boolean;
  /** The one gate: `app.can('feed')`. Free and Plus features are listed in src/domain/access.ts. */
  can: (feature: Feature) => boolean;
  /** Stores what the store answered after a purchase or a restore. Returns the new state. */
  applyCustomerInfo: (info: CustomerInfo) => SubscriptionState;
  /** Asks the store what the user owns (cheap, works offline) and brings the stored copy up to date. */
  refreshSubscription: () => Promise<void>;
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
  /** The future-you pictures are made: remembers which goals they are for. */
  setFutureYou: (goalIds: GoalId[]) => void;
  /** Forgets the photos, the consent and the pictures. The "show future me" preference stays. */
  clearFutureYou: () => void;
  setFeel: (v: ScrollFeel) => void;
  toggleMoreOf: (v: string) => void;
  toggleTaste: (v: string) => void;
  toggleAvoid: (v: string) => void;
  setRemTime: (v: string) => void;
  setRemDays: (v: number) => void;
  setNotif: (v: boolean) => void;
  setRegion: (v: Region) => void;
  setSelectedPlan: (v: PlanId) => void;
  setPlanItems: (v: PlanItem[] | ((p: PlanItem[]) => PlanItem[])) => void;
  toggleSave: (item: SavedItem) => void;
  isSaved: (id: string) => boolean;
  addToPlan: (item: PlanItem) => void;
  inPlan: (id: string) => boolean;
  markDidIt: (id: string) => void;
  markLess: (id: string) => void;
  resetDemo: () => void;
  /** The demo drop flow's guesser. Everything else goes through `getServices()`. */
  services: {
    ai: typeof mockAi;
  };
};

const AppContext = createContext<AppContextValue | null>(null);

function toggleIn(arr: string[], v: string): string[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

/** The same state back when the subscription did not change, so nothing is written or synced for nothing. */
function withSubscription(state: Persisted, next: SubscriptionState): Persisted {
  return JSON.stringify(next) === JSON.stringify(state.subscription) ? state : { ...state, subscription: next };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Persisted>(defaults);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState('');

  const [writer] = useState(createWriter);

  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });

  /** Counts answers from the store, so a slow refresh never overwrites a purchase that finished after it started. */
  const storeAnswers = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const applyCustomerInfo = useCallback((info: CustomerInfo) => {
    storeAnswers.current += 1;
    const next = subscriptionFromCustomerInfo(info, latest.current.subscription, Date.now());
    setState((s) => withSubscription(s, next));
    return next;
  }, []);

  const refreshSubscription = useCallback(async () => {
    const mine = ++storeAnswers.current;
    let info: CustomerInfo | null = null;
    try {
      const { purchases } = getServices();
      // A demo plan from a build older than the mock store, running or ended by mistake: the store takes it in before it answers.
      await purchases.adoptForDemo?.(latest.current.subscription);
      info = await purchases.getCustomerInfo();
    } catch {
      // No answer from the store: the stored copy stands, moved on by the clock.
    }
    if (!mounted.current || mine !== storeAnswers.current) return;
    setState((s) => {
      const now = Date.now();
      return withSubscription(s, info ? subscriptionFromCustomerInfo(info, s.subscription, now) : resolveSubscription(s.subscription, now));
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadState(migrate).then((loaded) => {
      if (cancelled) return;
      setState(loaded);
      // The refresh below reads the plan from here, before the render that would have put it there.
      latest.current = loaded;
      setHydrated(true);
      // The stored copy is on screen at once; the store then confirms or corrects it.
      void refreshSubscription();
    });
    return () => {
      cancelled = true;
    };
  }, [refreshSubscription]);

  // The real store pushes changes by itself (a renewal, a refund, a purchase on another device).
  // The demo store has nothing to push, so it leaves this out.
  useEffect(() => {
    if (!hydrated) return undefined;
    return getServices().purchases.subscribeCustomerInfo?.((info) => {
      if (mounted.current) applyCustomerInfo(info);
    });
  }, [hydrated, applyCustomerInfo]);

  // Debounced writes, flushed when the app goes to the background or the page closes.
  useEffect(() => {
    if (hydrated) writer.schedule(state);
  }, [state, hydrated, writer]);

  // Backend sync starts once the stored state is in and hears every state after that.
  // What it pulls comes back through setState, so it is saved locally like any other edit.
  useEffect(() => {
    if (hydrated) return getServices().backend.start(setState);
  }, [hydrated]);

  useEffect(() => {
    if (hydrated) getServices().backend.stateChanged(state);
  }, [state, hydrated]);

  // Analytics identity: one anonymous id and four coarse traits, sent again when a trait changes.
  const [identity, setIdentity] = useState(0);
  const traits = JSON.stringify(traitsFor(state));
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    void getAnonymousId().then((id) => {
      if (!cancelled) identifyUser(id, JSON.parse(traits));
    });
    return () => {
      cancelled = true;
    };
  }, [hydrated, traits, identity]);

  useEffect(() => {
    const flush = () => void writer.flush();
    // Back in the foreground: the plan may have changed in the store's own settings.
    const sub = AppState.addEventListener('change', (s) => (s === 'active' ? void refreshSubscription() : flush()));
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    if (web) window.addEventListener('pagehide', flush);
    return () => {
      sub.remove();
      if (web) window.removeEventListener('pagehide', flush);
    };
  }, [writer, refreshSubscription]);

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
    writer.cancel();
    setState({ ...defaults, phase: 'splash' });
    clearState().catch(() => undefined);
    // Also forgets the sync notes and signs out, so the next start is a new guest.
    void getServices().backend.reset();
    // The mock store forgets its purchase, so the demo starts free again. A real store has nothing to clear.
    storeAnswers.current += 1;
    try {
      void getServices().purchases.resetForDemo?.()?.catch(() => undefined);
    } catch {
      // A store that cannot be cleared is no reason to keep the demo from resetting.
    }
    // A new anonymous id: the next events are a new person as far as analytics can tell.
    resetAnalytics();
    void clearAnonymousId().then(() => (mounted.current ? setIdentity((n) => n + 1) : undefined));
    showToast('Demo reset');
  }, [showToast, writer]);

  const value = useMemo<AppContextValue>(
    () => ({
      ...state,
      language: state.languages[0] ?? 'English',
      hydrated,
      isPro: canUse('feed', state.subscription),
      can: (feature) => canUse(feature, state.subscription),
      applyCustomerInfo,
      refreshSubscription,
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
      setFutureYou: (goalIds) => patch({ futureYouReady: true, futureYouGoals: goalIds }),
      clearFutureYou: () => patch({ selfieShots: 0, selfieConsent: false, futureYouReady: false, futureYouGoals: [] }),
      setFeel: (v) => patch({ feel: v }),
      toggleMoreOf: (v) => setState((s) => ({ ...s, moreOf: toggleIn(s.moreOf, v) })),
      toggleTaste: (v) => setState((s) => ({ ...s, tastes: toggleIn(s.tastes, v) })),
      toggleAvoid: (v) => setState((s) => ({ ...s, avoid: toggleIn(s.avoid, v) })),
      setRemTime: (v) => patch({ remTime: v }),
      setRemDays: (v) => patch({ remDays: v }),
      setNotif: (v) => patch({ notif: v }),
      setRegion: (v) => patch({ region: v }),
      setSelectedPlan: (v) => patch({ selectedPlan: v }),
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
      },
    }),
    [
      state,
      hydrated,
      applyCustomerInfo,
      refreshSubscription,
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

/**
 * Shows `fallback` until the stored state has loaded. Before that the context
 * only holds the defaults, which is also all the static web export can know, so
 * anything that reads state must sit below this gate. The fallback has to render
 * the same on the server and on the first client render (React error #418 otherwise).
 */
export function HydrationGate({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  return <>{useApp().hydrated ? children : fallback}</>;
}
