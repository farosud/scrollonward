/**
 * The price table: the only place a price or a trial length is written down.
 * The mock store builds its offerings from it; the paywall and Profile read
 * prices from those offerings (through `offerFromPackage`), never from here.
 * With the real store the prices come from App Store Connect and this table
 * is only what the mock shows.
 */
import type { PlanId, Region } from '@/src/types';

import {
  OFFERING_DEFAULT,
  OFFERING_WINBACK,
  PACKAGE_ANNUAL,
  PACKAGE_MONTHLY,
  PACKAGE_WINBACK,
  type Offering,
  type Offerings,
  type Package,
  type PackageType,
} from './types';

export type PriceRow = { price: number; currencyCode: string; trialDays: number };

/** Argentina is its own storefront, priced in USD. */
export const PRICE_TABLE: Record<Region, Record<PlanId, PriceRow>> = {
  US: {
    annual: { price: 59.99, currencyCode: 'USD', trialDays: 7 },
    monthly: { price: 12.99, currencyCode: 'USD', trialDays: 3 },
    winback: { price: 39.99, currencyCode: 'USD', trialDays: 7 },
  },
  AR: {
    annual: { price: 29.99, currencyCode: 'USD', trialDays: 7 },
    monthly: { price: 5.99, currencyCode: 'USD', trialDays: 3 },
    winback: { price: 19.99, currencyCode: 'USD', trialDays: 7 },
  },
};

type ProductSpec = { productId: string; title: string; packageId: string; packageType: PackageType; periodDays: number; offeringId: string };

/** One store product per plan, the same in every storefront. */
export const PRODUCTS: Record<PlanId, ProductSpec> = {
  annual: { productId: 'so_plus_annual', title: 'ScrollOnward Plus (Annual)', packageId: PACKAGE_ANNUAL, packageType: 'ANNUAL', periodDays: 365, offeringId: OFFERING_DEFAULT },
  monthly: { productId: 'so_plus_monthly', title: 'ScrollOnward Plus (Monthly)', packageId: PACKAGE_MONTHLY, packageType: 'MONTHLY', periodDays: 30, offeringId: OFFERING_DEFAULT },
  winback: { productId: 'so_plus_annual_winback', title: 'ScrollOnward Plus (Annual, first year)', packageId: PACKAGE_WINBACK, packageType: 'CUSTOM', periodDays: 365, offeringId: OFFERING_WINBACK },
};

const PLANS = Object.keys(PRODUCTS) as PlanId[];

/** "$59.99": two decimals, the symbol in front. Every storefront here bills in USD. */
export function formatPrice(price: number, currencyCode: string): string {
  const amount = price.toFixed(2);
  return currencyCode === 'USD' ? `$${amount}` : `${amount} ${currencyCode}`;
}

function packageFor(planId: PlanId, region: Region): Package {
  const spec = PRODUCTS[planId];
  const row = PRICE_TABLE[region][planId];
  return {
    identifier: spec.packageId,
    packageType: spec.packageType,
    offeringIdentifier: spec.offeringId,
    product: {
      identifier: spec.productId,
      title: spec.title,
      price: row.price,
      priceString: formatPrice(row.price, row.currencyCode),
      currencyCode: row.currencyCode,
      introPrice: row.trialDays > 0 ? { periodDays: row.trialDays, priceString: 'Free' } : null,
      periodDays: spec.periodDays,
    },
  };
}

/** The offerings of a storefront: the default one (annual and monthly) and the win-back, apart. */
export function offeringsFor(region: Region): Offerings {
  const annual = packageFor('annual', region);
  const monthly = packageFor('monthly', region);
  const current: Offering = { identifier: OFFERING_DEFAULT, availablePackages: [annual, monthly], annual, monthly };
  const winback: Offering = { identifier: OFFERING_WINBACK, availablePackages: [packageFor('winback', region)] };
  return { current, all: { [OFFERING_DEFAULT]: current, [OFFERING_WINBACK]: winback } };
}

/** The plan a store product belongs to, or null for a product this build does not know. */
export function planIdForProduct(productIdentifier: string): PlanId | null {
  return PLANS.find((planId) => PRODUCTS[planId].productId === productIdentifier) ?? null;
}

/** The plan a package sells: by its package id first (the real store's product ids may differ), then by product. */
export function planIdOfPackage(pkg: Package): PlanId {
  if (pkg.identifier === PACKAGE_WINBACK || pkg.offeringIdentifier === OFFERING_WINBACK) return 'winback';
  if (pkg.identifier === PACKAGE_MONTHLY || pkg.packageType === 'MONTHLY') return 'monthly';
  if (pkg.identifier === PACKAGE_ANNUAL || pkg.packageType === 'ANNUAL') return 'annual';
  return planIdForProduct(pkg.product.identifier) ?? (pkg.product.periodDays < 365 ? 'monthly' : 'annual');
}

/** The package that sells a plan, if the offerings list it. */
export function packageForPlan(offerings: Offerings | null, planId: PlanId): Package | null {
  if (!offerings) return null;
  if (planId === 'winback') return offerings.all[OFFERING_WINBACK]?.availablePackages[0] ?? null;
  const current = offerings.current;
  if (!current) return null;
  return (planId === 'annual' ? current.annual : current.monthly) ?? current.availablePackages.find((p) => planIdOfPackage(p) === planId) ?? null;
}
