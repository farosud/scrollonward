import type { PlanId, Region, SubscriptionStatus } from '@/src/types';

export type PlanOffer = {
  id: PlanId;
  title: string;
  priceLabel: string;
  note: string;
  badge?: string;
  trialDays: number;
  cta: string;
};

export interface SubscriptionsService {
  getOffers(region: Region): PlanOffer[];
  getWinbackOffer(region: Region): PlanOffer;
  purchase(plan: PlanId, region: Region): Promise<SubscriptionStatus>;
  restore(): Promise<SubscriptionStatus | null>;
}

const US: Record<'annual' | 'monthly' | 'winback', PlanOffer> = {
  annual: {
    id: 'annual',
    title: 'Annual',
    priceLabel: '$59.99 / year',
    note: 'About $5 a month. 7 days free.',
    badge: 'Save 61%',
    trialDays: 7,
    cta: 'Start 7-day free trial',
  },
  monthly: {
    id: 'monthly',
    title: 'Monthly',
    priceLabel: '$12.99 / month',
    note: '3-day trial. Cancel any time.',
    trialDays: 3,
    cta: 'Start 3-day free trial',
  },
  winback: {
    id: 'winback',
    title: 'Annual, first year',
    priceLabel: '$39.99 / year',
    note: 'Softer offer. No countdown. 7 days free.',
    badge: 'Special offer',
    trialDays: 7,
    cta: 'Start trial at $39.99 / year',
  },
};

const AR: Record<'annual' | 'monthly' | 'winback', PlanOffer> = {
  annual: {
    id: 'annual',
    title: 'Annual',
    priceLabel: '$29.99 / year',
    note: 'Argentina storefront (USD). 7 days free.',
    badge: 'Save 58%',
    trialDays: 7,
    cta: 'Start 7-day free trial',
  },
  monthly: {
    id: 'monthly',
    title: 'Monthly',
    priceLabel: '$5.99 / month',
    note: '3-day trial. Cancel any time.',
    trialDays: 3,
    cta: 'Start 3-day free trial',
  },
  winback: {
    id: 'winback',
    title: 'Annual, first year',
    priceLabel: '$19.99 / year',
    note: 'Softer offer for Argentina. No countdown.',
    badge: 'Special offer',
    trialDays: 7,
    cta: 'Start trial at $19.99 / year',
  },
};

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const mockSubscriptions: SubscriptionsService = {
  getOffers(region) {
    const table = region === 'AR' ? AR : US;
    return [table.annual, table.monthly];
  },
  getWinbackOffer(region) {
    return region === 'AR' ? AR.winback : US.winback;
  },
  async purchase(plan, region) {
    await new Promise((r) => setTimeout(r, 1000));
    const table = region === 'AR' ? AR : US;
    const offer = table[plan === 'winback' ? 'winback' : plan];
    if (offer.trialDays > 0) {
      return { kind: 'trial', plan, endsAt: addDays(offer.trialDays) };
    }
    return { kind: 'active', plan, renewsAt: addDays(30) };
  },
  async restore() {
    await new Promise((r) => setTimeout(r, 600));
    return null;
  },
};
