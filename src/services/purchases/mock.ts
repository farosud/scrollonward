/**
 * The mock store: a pretend App Store account that holds at most one
 * subscription, kept under its own storage key so it survives a restart like a
 * real purchase would. No network, no charge.
 *
 * A purchase of a product with a free trial starts the trial; one without
 * starts a paid period. Time is read from the injected clock: a trial that ran
 * out has become a paid period, and a paid period has rolled over to its next
 * renewal (`resolveSubscription`), the way an auto renewing subscription does.
 * Nothing here ever expires on its own.
 *
 * Builds before this store kept the demo purchase in the app's own state and
 * wrote nothing here. `adoptForDemo` takes such a plan into the account the
 * first time the app asks, so the store and the app agree from then on. That
 * includes a plan the first build with this store ended by mistake.
 *
 * Scenarios (EXPO_PUBLIC_PURCHASES_MOCK, read by the registry):
 *   ok          the default: purchases and restores work
 *   restorable  the account already owns an annual plan that this install has
 *               not picked up yet, so "Restore purchases" finds it
 *   cancel      every purchase ends as if the person closed the store sheet
 *   error       every purchase fails with a network error
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { activate, addDays, isEntitled, isSubscriptionState, planPeriodDays, resolveSubscription, startTrial, type SubscriptionState } from '@/src/domain/subscription';

import { customerInfoFromSubscription } from './entitlement';
import { PRODUCTS, offeringsFor, planIdOfPackage } from './prices';
import { PurchasesError, emptyCustomerInfo, type CustomerInfo, type PurchasesService } from './types';

export const MOCK_STORE_KEY = 'scrollonward:purchases:mock:v1';
export const MOCK_APP_USER_ID = '$RCAnonymousID:mock';
/** About a second for a purchase, like the store sheet; a restore takes 0.6 of it. */
export const MOCK_PURCHASE_DELAY_MS = 1000;

const DAY_MS = 86_400_000;

export type PurchasesScenario = 'ok' | 'restorable' | 'cancel' | 'error';

export const PURCHASES_SCENARIOS: readonly PurchasesScenario[] = ['ok', 'restorable', 'cancel', 'error'];

/** Anything that is not a known scenario is `ok`. */
export function parsePurchasesScenario(value: string | undefined): PurchasesScenario {
  const wanted = (value ?? '').trim().toLowerCase();
  return PURCHASES_SCENARIOS.find((s) => s === wanted) ?? 'ok';
}

export type MockStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** What the pretend store account holds. */
type StoreRecord = {
  version: 1;
  /** The one subscription of the account, if it has bought one. */
  owned: { productIdentifier: string; state: SubscriptionState } | null;
  /** Whether this install knows about it: true after a purchase or a restore. */
  synced: boolean;
};

export type MockPurchasesOptions = {
  now?: () => number;
  /** How long a purchase takes. 0 answers without a timer, for tests. */
  delayMs?: number;
  scenario?: PurchasesScenario;
  storage?: MockStorage;
};

export function createMockPurchases(options: MockPurchasesOptions = {}): PurchasesService {
  const now = options.now ?? Date.now;
  const delayMs = options.delayMs ?? MOCK_PURCHASE_DELAY_MS;
  const scenario = options.scenario ?? 'ok';
  const storage = options.storage ?? AsyncStorage;

  const wait = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

  /** What the account holds before this install has stored anything. */
  function fresh(): StoreRecord {
    if (scenario !== 'restorable') return { version: 1, owned: null, synced: false };
    // Bought a month ago, on another device or before a reinstall.
    return { version: 1, owned: { productIdentifier: PRODUCTS.annual.productId, state: activate('annual', now() - 30 * DAY_MS) }, synced: false };
  }

  async function read(): Promise<StoreRecord> {
    let record = fresh();
    try {
      const raw = await storage.getItem(MOCK_STORE_KEY);
      const stored = raw ? (JSON.parse(raw) as Partial<StoreRecord> | null) : null;
      if (stored && typeof stored === 'object' && stored.version === 1) {
        const owned = stored.owned && typeof stored.owned.productIdentifier === 'string' && isSubscriptionState(stored.owned.state) ? stored.owned : null;
        record = { version: 1, owned, synced: stored.synced === true && !!owned };
      }
    } catch {
      // Unreadable: the account as it would be with nothing stored.
    }
    // The clock moves the subscription on: trial to paid, paid to the next period.
    if (record.owned) record = { ...record, owned: { ...record.owned, state: resolveSubscription(record.owned.state, now()) } };
    return record;
  }

  async function write(record: StoreRecord): Promise<void> {
    try {
      await storage.setItem(MOCK_STORE_KEY, JSON.stringify(record));
    } catch {
      throw new PurchasesError('store_problem', 'The purchase could not be saved on this device.');
    }
  }

  function infoOf(record: StoreRecord): CustomerInfo {
    if (!record.owned || !record.synced) return emptyCustomerInfo(MOCK_APP_USER_ID, new Date(now()).toISOString());
    return customerInfoFromSubscription(record.owned.state, record.owned.productIdentifier, MOCK_APP_USER_ID, now());
  }

  return {
    async getOfferings(region) {
      return offeringsFor(region);
    },

    async purchasePackage(pkg) {
      await wait(delayMs);
      if (scenario === 'cancel') throw new PurchasesError('cancelled', 'The purchase was cancelled.');
      if (scenario === 'error') throw new PurchasesError('network', 'The store could not be reached.');
      const record = await read();
      if (record.owned && record.owned.productIdentifier === pkg.product.identifier && isEntitled(record.owned.state)) {
        // The account already has this plan: nothing is bought twice, and the answer says what it holds.
        const known: StoreRecord = { ...record, synced: true };
        await write(known);
        throw new PurchasesError('already_purchased', 'This plan is already active on this account.', { customerInfo: infoOf(known) });
      }
      const planId = planIdOfPackage(pkg);
      const trialDays = pkg.product.introPrice?.periodDays ?? 0;
      const state = trialDays > 0 ? startTrial(planId, trialDays, now()) : activate(planId, now());
      const next: StoreRecord = { version: 1, owned: { productIdentifier: pkg.product.identifier, state }, synced: true };
      await write(next);
      return { customerInfo: infoOf(next) };
    },

    async restorePurchases() {
      await wait(Math.round(delayMs * 0.6));
      const record = await read();
      if (!record.owned) return infoOf(record);
      const next: StoreRecord = { ...record, synced: true };
      await write(next);
      return infoOf(next);
    },

    async getCustomerInfo() {
      return infoOf(await read());
    },

    async adoptForDemo(held) {
      if (held.status === 'none') return;
      // This store never lapses a plan and always keeps a record of one it holds, so "expired" with no
      // record is a demo plan that a build ended by mistake on its first start: it comes back as the paid plan.
      const state: SubscriptionState =
        held.status === 'expired'
          ? { status: 'active', planId: held.planId, startedAt: held.expiredAt, renewsAt: addDays(Date.parse(held.expiredAt), planPeriodDays(held.planId)) }
          : held;
      try {
        // Anything stored is the account's own word, and it wins.
        if ((await storage.getItem(MOCK_STORE_KEY)) !== null) return;
        await write({ version: 1, owned: { productIdentifier: PRODUCTS[held.planId].productId, state }, synced: true });
      } catch {
        // Not adopted: the account answers as it would have.
      }
    },

    async resetForDemo() {
      await storage.removeItem(MOCK_STORE_KEY).catch(() => undefined);
    },
  };
}
