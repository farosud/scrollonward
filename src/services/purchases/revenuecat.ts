/**
 * RevenueCat behind `PurchasesService`. NOT wired in: the registry uses the
 * mock store until the SDK and a key exist. This file does not import the SDK;
 * it takes the SDK's `Purchases` object as an argument and only knows its shape.
 *
 * To plug the real store in:
 *   1. Make a development build (`npx expo install react-native-purchases`,
 *      then `eas build --profile development`). Expo Go cannot run the native
 *      SDK: real purchases need a dev build, and without one only RevenueCat's
 *      own preview / Test Store mode works (see their Expo docs before relying
 *      on it). Until then the mock store in `mock.ts` is what the app uses.
 *   2. In the RevenueCat dashboard: create the entitlement "pro"
 *      (`ENTITLEMENT_ID`; the app calls it Plus), attach the annual and monthly
 *      products to it, put them in the current offering as the `$rc_annual` and
 *      `$rc_monthly` packages, and add an offering "winback" with one package
 *      `winback_annual` for the softer annual offer. Trial lengths and prices
 *      are set in App Store Connect and Google Play, per storefront.
 *   3. At startup, before the first screen, with the public SDK key:
 *        import Purchases from 'react-native-purchases';
 *        Purchases.configure({ apiKey: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY });
 *      (The public SDK key is made to ship in the app. Never the secret `sk_` key.)
 *   4. In `createDefaultServices()` (src/services/registry.ts), when the key is
 *      set, return `createRevenueCatPurchases(Purchases)` as `purchases`.
 *   5. When the app has accounts, call `Purchases.logIn(userId)` after sign in
 *      so the server's `subscription_status` row and the store agree on who paid.
 *
 * Error codes below are RevenueCat's `PURCHASES_ERROR_CODE` values: check them
 * against the installed SDK version when wiring this in.
 */
import type { Region } from '@/src/types';

import {
  PurchasesError,
  type CustomerInfo,
  type EntitlementInfo,
  type Offering,
  type Offerings,
  type Package,
  type PackageType,
  type Product,
  type PurchasesErrorCode,
  type PurchasesService,
} from './types';

// ---------------------------------------------------------------------------
// The parts of react-native-purchases this adapter reads, typed here.

export type RcIntroPrice = {
  price: number;
  priceString: string;
  periodUnit: 'DAY' | 'WEEK' | 'MONTH' | 'YEAR' | string;
  periodNumberOfUnits: number;
};

export type RcProduct = {
  identifier: string;
  title: string;
  price: number;
  priceString: string;
  currencyCode: string;
  introPrice?: RcIntroPrice | null;
  /** ISO 8601: "P1Y", "P1M", "P1W". */
  subscriptionPeriod?: string | null;
};

export type RcPackage = {
  identifier: string;
  packageType: string;
  product: RcProduct;
  offeringIdentifier?: string;
  presentedOfferingContext?: { offeringIdentifier?: string | null } | null;
};

export type RcOffering = {
  identifier: string;
  availablePackages: RcPackage[];
  annual?: RcPackage | null;
  monthly?: RcPackage | null;
};

export type RcOfferings = { current: RcOffering | null; all: Record<string, RcOffering> };

export type RcEntitlementInfo = {
  identifier: string;
  isActive: boolean;
  willRenew: boolean;
  /** "NORMAL", "INTRO", "TRIAL" or "PREPAID". */
  periodType: string;
  productIdentifier: string;
  latestPurchaseDate: string;
  expirationDate: string | null;
};

export type RcCustomerInfo = {
  originalAppUserId: string;
  entitlements: { active: Record<string, RcEntitlementInfo>; all: Record<string, RcEntitlementInfo> };
  activeSubscriptions: string[];
  managementURL: string | null;
  requestDate: string;
};

/** The four calls the app needs, as the SDK's `Purchases` object has them. */
export interface PurchasesSdkLike {
  getOfferings(): Promise<RcOfferings>;
  purchasePackage(pkg: RcPackage): Promise<{ customerInfo: RcCustomerInfo }>;
  restorePurchases(): Promise<RcCustomerInfo>;
  getCustomerInfo(): Promise<RcCustomerInfo>;
}

// ---------------------------------------------------------------------------
// RevenueCat shapes -> ours

const UNIT_DAYS: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };

/** "P1Y" is 365, "P1M" 30, "P3M" 90, "P1W" 7. Unknown is 0. */
export function periodDaysOf(iso: string | null | undefined): number {
  const m = /^P(\d+)([DWMY])$/i.exec((iso ?? '').trim());
  if (!m) return 0;
  const unit = { D: 1, W: 7, M: 30, Y: 365 }[m[2].toUpperCase() as 'D' | 'W' | 'M' | 'Y'];
  return Number(m[1]) * unit;
}

function packageTypeOf(type: string): PackageType {
  return type === 'ANNUAL' || type === 'MONTHLY' ? type : 'CUSTOM';
}

export function mapProduct(product: RcProduct, packageType: PackageType): Product {
  const intro = product.introPrice;
  // Only a free intro period is a trial here. A discounted first period is left out rather than called free.
  const trialDays = intro && intro.price === 0 ? (UNIT_DAYS[intro.periodUnit] ?? 0) * intro.periodNumberOfUnits : 0;
  return {
    identifier: product.identifier,
    title: product.title,
    price: product.price,
    priceString: product.priceString,
    currencyCode: product.currencyCode,
    introPrice: intro && trialDays > 0 ? { periodDays: trialDays, priceString: intro.priceString } : null,
    periodDays: periodDaysOf(product.subscriptionPeriod) || (packageType === 'MONTHLY' ? 30 : 365),
  };
}

export function mapPackage(pkg: RcPackage, offeringIdentifier: string): Package {
  const packageType = packageTypeOf(pkg.packageType);
  return {
    identifier: pkg.identifier,
    packageType,
    product: mapProduct(pkg.product, packageType),
    offeringIdentifier: pkg.presentedOfferingContext?.offeringIdentifier ?? pkg.offeringIdentifier ?? offeringIdentifier,
  };
}

export function mapOffering(offering: RcOffering): Offering {
  const availablePackages = offering.availablePackages.map((p) => mapPackage(p, offering.identifier));
  const find = (pkg: RcPackage | null | undefined) => (pkg ? availablePackages.find((p) => p.identifier === pkg.identifier) : undefined);
  return { identifier: offering.identifier, availablePackages, annual: find(offering.annual), monthly: find(offering.monthly) };
}

export function mapOfferings(offerings: RcOfferings): Offerings {
  const all: Record<string, Offering> = {};
  for (const key of Object.keys(offerings.all ?? {})) all[key] = mapOffering(offerings.all[key]);
  const current = offerings.current ? (all[offerings.current.identifier] ?? mapOffering(offerings.current)) : null;
  return { current, all };
}

export function mapEntitlement(entitlement: RcEntitlementInfo): EntitlementInfo {
  return {
    identifier: entitlement.identifier,
    isActive: entitlement.isActive,
    willRenew: entitlement.willRenew,
    periodType: entitlement.periodType === 'TRIAL' ? 'trial' : 'normal',
    productIdentifier: entitlement.productIdentifier,
    latestPurchaseDate: entitlement.latestPurchaseDate,
    expirationDate: entitlement.expirationDate ?? null,
  };
}

export function mapCustomerInfo(info: RcCustomerInfo): CustomerInfo {
  const each = (from: Record<string, RcEntitlementInfo> | undefined) => {
    const out: Record<string, EntitlementInfo> = {};
    for (const key of Object.keys(from ?? {})) out[key] = mapEntitlement(from![key]);
    return out;
  };
  return {
    originalAppUserId: info.originalAppUserId,
    entitlements: { active: each(info.entitlements?.active), all: each(info.entitlements?.all) },
    activeSubscriptions: [...(info.activeSubscriptions ?? [])],
    managementURL: info.managementURL ?? null,
    requestDate: info.requestDate,
  };
}

// ---------------------------------------------------------------------------
// RevenueCat errors -> PurchasesError

/** `PURCHASES_ERROR_CODE`, by number and by name. */
const ERROR_CODES: Record<string, PurchasesErrorCode> = {
  '1': 'cancelled',
  PURCHASE_CANCELLED_ERROR: 'cancelled',
  '2': 'store_problem',
  STORE_PROBLEM_ERROR: 'store_problem',
  '3': 'store_problem',
  PURCHASE_NOT_ALLOWED_ERROR: 'store_problem',
  '5': 'store_problem',
  PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR: 'store_problem',
  '6': 'already_purchased',
  PRODUCT_ALREADY_PURCHASED_ERROR: 'already_purchased',
  '10': 'network',
  NETWORK_ERROR: 'network',
  '35': 'network',
  OFFLINE_CONNECTION_ERROR: 'network',
};

export function mapPurchasesError(error: unknown): PurchasesError {
  if (error instanceof PurchasesError) return error;
  const e = (error && typeof error === 'object' ? error : {}) as { userCancelled?: unknown; code?: unknown; message?: unknown };
  const message = typeof e.message === 'string' ? e.message : undefined;
  if (e.userCancelled === true) return new PurchasesError('cancelled', message);
  const code = typeof e.code === 'string' || typeof e.code === 'number' ? ERROR_CODES[String(e.code)] : undefined;
  return new PurchasesError(code ?? 'unknown', message);
}

// ---------------------------------------------------------------------------

export function createRevenueCatPurchases(sdk: PurchasesSdkLike, opts: { onError?: (error: PurchasesError) => void } = {}): PurchasesService {
  /** The SDK wants its own package object back, so the ones last listed are kept by offering and id. */
  const listed = new Map<string, RcPackage>();
  const keyOf = (offeringIdentifier: string, identifier: string) => `${offeringIdentifier}/${identifier}`;

  function remember(offerings: RcOfferings): void {
    listed.clear();
    const all = { ...(offerings.all ?? {}) };
    if (offerings.current) all[offerings.current.identifier] = offerings.current;
    for (const offering of Object.values(all)) {
      for (const pkg of offering.availablePackages) listed.set(keyOf(offering.identifier, pkg.identifier), pkg);
    }
  }

  async function run<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      const mapped = mapPurchasesError(error);
      opts.onError?.(mapped);
      throw mapped;
    }
  }

  return {
    // The storefront is the store account's, not the app's: `region` is not sent anywhere.
    getOfferings(_region: Region) {
      return run(async () => {
        const offerings = await sdk.getOfferings();
        remember(offerings);
        return mapOfferings(offerings);
      });
    },

    purchasePackage(pkg) {
      return run(async () => {
        const key = keyOf(pkg.offeringIdentifier, pkg.identifier);
        if (!listed.has(key)) remember(await sdk.getOfferings());
        const real = listed.get(key);
        if (!real) throw new PurchasesError('store_problem', 'This plan is not for sale right now.');
        const { customerInfo } = await sdk.purchasePackage(real);
        return { customerInfo: mapCustomerInfo(customerInfo) };
      });
    },

    restorePurchases() {
      return run(async () => mapCustomerInfo(await sdk.restorePurchases()));
    },

    getCustomerInfo() {
      return run(async () => mapCustomerInfo(await sdk.getCustomerInfo()));
    },
  };
}
