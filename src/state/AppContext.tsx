import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';

import { ONBOARDING_STEPS } from '@/src/data/onboarding';
import { defaults, migrate, type Persisted } from '@/src/state/schema';
import { clearState, createWriter, loadState } from '@/src/state/storage';
import { mockAi } from '@/src/services/ai';
import { mockImages } from '@/src/services/images';
import { getServices } from '@/src/services/registry';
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

const AppContext = createContext<AppContextValue | null>(null);

function toggleIn(arr: string[], v: string): string[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Persisted>(defaults);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState('');

  const [writer] = useState(createWriter);

  useEffect(() => {
    let cancelled = false;
    loadState(migrate).then((loaded) => {
      if (cancelled) return;
      setState(loaded);
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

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

  useEffect(() => {
    const flush = () => void writer.flush();
    const sub = AppState.addEventListener('change', (s) => (s === 'active' ? undefined : flush()));
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    if (web) window.addEventListener('pagehide', flush);
    return () => {
      sub.remove();
      if (web) window.removeEventListener('pagehide', flush);
    };
  }, [writer]);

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
    showToast('Demo reset');
  }, [showToast, writer]);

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

/**
 * Shows `fallback` until the stored state has loaded. Before that the context
 * only holds the defaults, which is also all the static web export can know, so
 * anything that reads state must sit below this gate. The fallback has to render
 * the same on the server and on the first client render (React error #418 otherwise).
 */
export function HydrationGate({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  return <>{useApp().hydrated ? children : fallback}</>;
}
