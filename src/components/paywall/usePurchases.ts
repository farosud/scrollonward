/**
 * The store, for screens: what is for sale in a region, and "Restore
 * purchases". Both go through the registry's purchases service and nothing else.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { isEntitled } from '@/src/domain';
import { track } from '@/src/services/analytics/track';
import type { Offerings, PurchasesService } from '@/src/services/purchases/types';
import { getServices } from '@/src/services/registry';
import { useApp } from '@/src/state/AppContext';
import type { Region } from '@/src/types';

/** What each store has already listed, so a screen opened a second time shows prices at once. */
const listed = new WeakMap<PurchasesService, Partial<Record<Region, Offerings>>>();

export type OfferingsStatus = 'loading' | 'ready' | 'error';

/** The offerings of a region. `reload` asks again after an error. */
export function useOfferings(region: Region): { offerings: Offerings | null; status: OfferingsStatus; reload: () => void } {
  const service = getServices().purchases;
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ service: PurchasesService; region: Region; attempt: number; offerings: Offerings | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const done = (offerings: Offerings | null) => {
      if (offerings) listed.set(service, { ...listed.get(service), [region]: offerings });
      if (!cancelled) setAnswer({ service, region, attempt, offerings });
    };
    let asked: Promise<Offerings>;
    try {
      asked = service.getOfferings(region);
    } catch (error) {
      asked = Promise.reject(error);
    }
    asked.then(done, () => done(null));
    return () => {
      cancelled = true;
    };
  }, [service, region, attempt]);

  const mine = answer && answer.service === service && answer.region === region && answer.attempt === attempt ? answer : null;
  const offerings = mine?.offerings ?? listed.get(service)?.[region] ?? null;
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { offerings, status: offerings ? 'ready' : mine ? 'error' : 'loading', reload };
}

export type RestoreOutcome = 'restored' | 'nothing' | 'error';
export type RestoreStatus = 'idle' | 'busy' | RestoreOutcome;

/** What the person reads after "Restore purchases". */
export const RESTORE_MESSAGES: Record<RestoreOutcome, string> = {
  restored: 'Purchases restored. Plus is on.',
  nothing: 'Nothing to restore on this account yet.',
  error: 'Restore did not go through. Try again in a moment.',
};

/**
 * "Restore purchases": asks the store what the account owns and stores the
 * answer. Resolves with the outcome, or null when a restore is already running.
 */
export function useRestorePurchases(): { status: RestoreStatus; message: string; restore: () => Promise<RestoreOutcome | null> } {
  const app = useApp();
  const [status, setStatus] = useState<RestoreStatus>('idle');
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const apply = useRef(app.applyCustomerInfo);
  useEffect(() => {
    apply.current = app.applyCustomerInfo;
  });

  const restore = useCallback(async () => {
    if (busy.current) return null;
    busy.current = true;
    setStatus('busy');
    track('restore_started');
    let outcome: RestoreOutcome;
    try {
      const info = await getServices().purchases.restorePurchases();
      // What the account owns is stored even if the screen is gone: it is theirs.
      const restored = isEntitled(apply.current(info));
      track('restore_completed', { restored });
      outcome = restored ? 'restored' : 'nothing';
    } catch {
      outcome = 'error';
    }
    busy.current = false;
    if (mounted.current) setStatus(outcome);
    return outcome;
  }, []);

  return { status, message: status === 'idle' || status === 'busy' ? '' : RESTORE_MESSAGES[status], restore };
}
