/**
 * The paywall's copy for a plan, made from a store package by one function, so
 * a label can never show a price or a trial length the store does not sell.
 * Pure: no React, no storage.
 */
import type { PlanId, Region } from '@/src/types';

import { planIdOfPackage } from './prices';
import { OFFERING_WINBACK, type Offering, type Offerings, type Package } from './types';

export type PlanOffer = {
  id: PlanId;
  title: string;
  /** "$59.99 / year" */
  priceLabel: string;
  note: string;
  badge?: string;
  /** 0 when the plan has no free trial. */
  trialDays: number;
  cta: string;
};

/** A package and the words the paywall shows for it. */
export type OfferRow = { pkg: Package; offer: PlanOffer };

const TITLES: Record<PlanId, string> = { annual: 'Annual', monthly: 'Monthly', winback: 'Annual, first year' };

function periodWord(periodDays: number): string {
  return periodDays >= 365 ? 'year' : periodDays >= 28 ? 'month' : 'week';
}

/** The currency mark of a formatted price: "$" from "$59.99". */
function symbolOf(priceString: string): string {
  return priceString.replace(/[\d.,\s]/g, '');
}

/** Whole percent saved by paying yearly instead of twelve months, rounded down so it never overstates. */
export function annualSaving(annual: Package, monthly: Package): number {
  const year = monthly.product.price * 12;
  if (!(year > 0) || annual.product.price >= year) return 0;
  return Math.floor((1 - annual.product.price / year) * 100);
}

/**
 * `region` picks the storefront wording (Argentina says it is billed in USD);
 * `monthly` is the plan the annual saving is measured against.
 */
export function offerFromPackage(pkg: Package, context: { region: Region; monthly?: Package }): PlanOffer {
  const id = planIdOfPackage(pkg);
  const { product } = pkg;
  const trialDays = product.introPrice?.periodDays ?? 0;
  const priceLabel = `${product.priceString} / ${periodWord(product.periodDays)}`;
  const free = trialDays ? ` ${trialDays} days free.` : '';
  const argentina = context.region === 'AR';

  if (id === 'winback') {
    return {
      id,
      title: TITLES.winback,
      priceLabel,
      note: argentina ? 'Softer offer for Argentina. No countdown.' : `Softer offer. No countdown.${free}`,
      badge: 'Special offer',
      trialDays,
      cta: trialDays ? `Start trial at ${priceLabel}` : `Subscribe at ${priceLabel}`,
    };
  }
  const cta = trialDays ? `Start ${trialDays}-day free trial` : `Subscribe for ${priceLabel}`;
  if (id === 'monthly') {
    return { id, title: TITLES.monthly, priceLabel, note: trialDays ? `${trialDays}-day trial. Cancel any time.` : 'Cancel any time.', trialDays, cta };
  }
  const saving = context.monthly ? annualSaving(pkg, context.monthly) : 0;
  const lead = argentina
    ? `Argentina storefront (${product.currencyCode}).`
    : `About ${symbolOf(product.priceString)}${Math.round(product.price / 12)} a month.`;
  return { id, title: TITLES.annual, priceLabel, note: `${lead}${free}`, badge: saving > 0 ? `Save ${saving}%` : undefined, trialDays, cta };
}

/** Every package of an offering with its copy, in the store's order. */
export function offersOf(offering: Offering | null | undefined, region: Region): OfferRow[] {
  if (!offering) return [];
  const monthly = offering.monthly;
  return offering.availablePackages.map((pkg) => ({ pkg, offer: offerFromPackage(pkg, { region, monthly }) }));
}

/** The plans of the regular paywall. */
export function paywallOffers(offerings: Offerings | null, region: Region): OfferRow[] {
  return offersOf(offerings?.current, region);
}

/** The softer offer, shown once after a closed onboarding paywall. */
export function winbackOffers(offerings: Offerings | null, region: Region): OfferRow[] {
  return offersOf(offerings?.all[OFFERING_WINBACK], region);
}
