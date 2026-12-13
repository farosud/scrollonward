import { offerFromPackage, annualSaving, paywallOffers, winbackOffers } from '../offers';
import { PRICE_TABLE, PRODUCTS, formatPrice, offeringsFor, packageForPlan, planIdForProduct, planIdOfPackage } from '../prices';
import { ENTITLEMENT_ID, OFFERING_DEFAULT, OFFERING_WINBACK, PACKAGE_ANNUAL, PACKAGE_MONTHLY, PACKAGE_WINBACK, type Package } from '../types';

describe('the price table', () => {
  it('holds the launch prices and trial lengths of each storefront', () => {
    expect(PRICE_TABLE).toEqual({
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
    });
  });

  it('formats a price the way the store does', () => {
    expect(formatPrice(59.99, 'USD')).toBe('$59.99');
    expect(formatPrice(5.9, 'USD')).toBe('$5.90');
    expect(formatPrice(4999, 'ARS')).toBe('4999.00 ARS');
  });

  it('unlocks the "pro" entitlement, whatever the app calls the tier', () => {
    expect(ENTITLEMENT_ID).toBe('pro');
  });
});

describe('offerings', () => {
  it.each([
    ['US', '$59.99', '$12.99'],
    ['AR', '$29.99', '$5.99'],
  ] as const)('lists annual and monthly in the current offering of %s', (region, annual, monthly) => {
    const { current } = offeringsFor(region);
    expect(current?.identifier).toBe(OFFERING_DEFAULT);
    expect(current?.availablePackages.map((p) => p.identifier)).toEqual([PACKAGE_ANNUAL, PACKAGE_MONTHLY]);
    expect(current?.annual?.product).toMatchObject({ identifier: 'so_plus_annual', priceString: annual, periodDays: 365, introPrice: { periodDays: 7, priceString: 'Free' } });
    expect(current?.monthly?.product).toMatchObject({ identifier: 'so_plus_monthly', priceString: monthly, periodDays: 30, introPrice: { periodDays: 3, priceString: 'Free' } });
    expect(current?.annual?.packageType).toBe('ANNUAL');
    expect(current?.monthly?.packageType).toBe('MONTHLY');
  });

  it.each([
    ['US', 39.99, '$39.99'],
    ['AR', 19.99, '$19.99'],
  ] as const)('keeps the win-back in its own offering in %s', (region, price, priceString) => {
    const offerings = offeringsFor(region);
    const winback = offerings.all[OFFERING_WINBACK];
    expect(winback.availablePackages).toHaveLength(1);
    expect(winback.availablePackages[0]).toMatchObject({
      identifier: PACKAGE_WINBACK,
      offeringIdentifier: OFFERING_WINBACK,
      product: { identifier: 'so_plus_annual_winback', price, priceString, periodDays: 365, introPrice: { periodDays: 7 } },
    });
    // Never mixed into what the regular paywall lists.
    expect(offerings.current?.availablePackages.some((p) => p.identifier === PACKAGE_WINBACK)).toBe(false);
    expect(offerings.all[OFFERING_DEFAULT]).toBe(offerings.current);
  });

  it('finds the package of a plan, and the plan of a package or a product', () => {
    const offerings = offeringsFor('US');
    for (const planId of ['annual', 'monthly', 'winback'] as const) {
      const pkg = packageForPlan(offerings, planId)!;
      expect(pkg.product.identifier).toBe(PRODUCTS[planId].productId);
      expect(planIdOfPackage(pkg)).toBe(planId);
      expect(planIdForProduct(pkg.product.identifier)).toBe(planId);
    }
    expect(packageForPlan(null, 'annual')).toBeNull();
    expect(packageForPlan({ current: null, all: {} }, 'annual')).toBeNull();
    expect(packageForPlan({ current: null, all: {} }, 'winback')).toBeNull();
    expect(planIdForProduct('something_else')).toBeNull();
  });

  it('reads the plan of a package the real store named differently', () => {
    const base = offeringsFor('US').current!.annual!;
    const custom = (product: Partial<Package['product']>): Package => ({ ...base, identifier: 'custom', packageType: 'CUSTOM', product: { ...base.product, identifier: 'com.app.x', ...product } });
    expect(planIdOfPackage(custom({ periodDays: 30 }))).toBe('monthly');
    expect(planIdOfPackage(custom({ periodDays: 365 }))).toBe('annual');
  });
});

describe('offerFromPackage', () => {
  const us = offeringsFor('US');
  const ar = offeringsFor('AR');

  it('writes the US paywall exactly as it reads today', () => {
    const [annual, monthly] = paywallOffers(us, 'US').map((row) => row.offer);
    expect(annual).toEqual({
      id: 'annual',
      title: 'Annual',
      priceLabel: '$59.99 / year',
      note: 'About $5 a month. 7 days free.',
      badge: 'Save 61%',
      trialDays: 7,
      cta: 'Start 7-day free trial',
    });
    expect(monthly).toEqual({
      id: 'monthly',
      title: 'Monthly',
      priceLabel: '$12.99 / month',
      note: '3-day trial. Cancel any time.',
      trialDays: 3,
      cta: 'Start 3-day free trial',
    });
  });

  it('writes the Argentina paywall with its own prices and says it bills in USD', () => {
    const [annual, monthly] = paywallOffers(ar, 'AR').map((row) => row.offer);
    expect(annual).toMatchObject({ priceLabel: '$29.99 / year', note: 'Argentina storefront (USD). 7 days free.', badge: 'Save 58%', cta: 'Start 7-day free trial' });
    expect(monthly).toMatchObject({ priceLabel: '$5.99 / month', note: '3-day trial. Cancel any time.' });
  });

  it('writes the win-back offer, with no countdown in either storefront', () => {
    const [usOffer] = winbackOffers(us, 'US').map((row) => row.offer);
    expect(usOffer).toEqual({
      id: 'winback',
      title: 'Annual, first year',
      priceLabel: '$39.99 / year',
      note: 'Softer offer. No countdown. 7 days free.',
      badge: 'Special offer',
      trialDays: 7,
      cta: 'Start trial at $39.99 / year',
    });
    const [arOffer] = winbackOffers(ar, 'AR').map((row) => row.offer);
    expect(arOffer).toMatchObject({ priceLabel: '$19.99 / year', note: 'Softer offer for Argentina. No countdown.', cta: 'Start trial at $19.99 / year' });
  });

  it('keeps each row tied to the package it describes', () => {
    for (const row of [...paywallOffers(us, 'US'), ...winbackOffers(us, 'US')]) {
      expect(row.offer.priceLabel.startsWith(row.pkg.product.priceString)).toBe(true);
      expect(row.offer.trialDays).toBe(row.pkg.product.introPrice?.periodDays ?? 0);
    }
  });

  it('never promises a trial or a saving the package does not have', () => {
    const annual = us.current!.annual!;
    const monthly = us.current!.monthly!;
    const noTrial: Package = { ...annual, product: { ...annual.product, introPrice: null } };
    const offer = offerFromPackage(noTrial, { region: 'US', monthly });
    expect(offer.trialDays).toBe(0);
    expect(offer.cta).toBe('Subscribe for $59.99 / year');
    expect(offer.note).toBe('About $5 a month.');
    expect(offerFromPackage({ ...monthly, product: { ...monthly.product, introPrice: null } }, { region: 'US' }).note).toBe('Cancel any time.');

    // With nothing to compare against there is no "Save" badge; a year that costs more than twelve months saves nothing.
    expect(offerFromPackage(annual, { region: 'US' }).badge).toBeUndefined();
    expect(annualSaving({ ...annual, product: { ...annual.product, price: 200 } }, monthly)).toBe(0);
    expect(annualSaving(annual, monthly)).toBe(61);
  });

  it('has nothing to show before the offerings load', () => {
    expect(paywallOffers(null, 'US')).toEqual([]);
    expect(winbackOffers(null, 'US')).toEqual([]);
  });
});
