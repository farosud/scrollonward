import { subscriptionFromCustomerInfo } from '../entitlement';
import { offerFromPackage } from '../offers';
import { packageForPlan } from '../prices';
import {
  createRevenueCatPurchases,
  mapCustomerInfo,
  mapOfferings,
  mapPurchasesError,
  periodDaysOf,
  type PurchasesSdkLike,
  type RcCustomerInfo,
  type RcOfferings,
  type RcPackage,
} from '../revenuecat';
import { ENTITLEMENT_ID, PurchasesError, isPurchasesError } from '../types';

const NOW = Date.parse('2026-12-13T12:00:00.000Z');

// What react-native-purchases hands back, with the store's own product ids.
const rcAnnual: RcPackage = {
  identifier: '$rc_annual',
  packageType: 'ANNUAL',
  presentedOfferingContext: { offeringIdentifier: 'default' },
  product: {
    identifier: 'com.scrollonward.plus.annual',
    title: 'Plus Annual',
    price: 59.99,
    priceString: '$59.99',
    currencyCode: 'USD',
    subscriptionPeriod: 'P1Y',
    introPrice: { price: 0, priceString: '$0.00', periodUnit: 'DAY', periodNumberOfUnits: 7 },
  },
};
const rcMonthly: RcPackage = {
  identifier: '$rc_monthly',
  packageType: 'MONTHLY',
  product: {
    identifier: 'com.scrollonward.plus.monthly',
    title: 'Plus Monthly',
    price: 12.99,
    priceString: '$12.99',
    currencyCode: 'USD',
    subscriptionPeriod: 'P1M',
    introPrice: { price: 0, priceString: '$0.00', periodUnit: 'DAY', periodNumberOfUnits: 3 },
  },
};
const rcWinback: RcPackage = {
  identifier: 'winback_annual',
  packageType: 'CUSTOM',
  product: { identifier: 'com.scrollonward.plus.annual.winback', title: 'Plus Annual, first year', price: 39.99, priceString: '$39.99', currencyCode: 'USD', subscriptionPeriod: 'P1Y', introPrice: { price: 0, priceString: '$0.00', periodUnit: 'WEEK', periodNumberOfUnits: 1 } },
};

function rcOfferings(): RcOfferings {
  const current = { identifier: 'default', availablePackages: [rcAnnual, rcMonthly], annual: rcAnnual, monthly: rcMonthly };
  return { current, all: { default: current, winback: { identifier: 'winback', availablePackages: [rcWinback] } } };
}

function rcInfo(periodType: 'TRIAL' | 'NORMAL' | null): RcCustomerInfo {
  const info: RcCustomerInfo = {
    originalAppUserId: '$RCAnonymousID:abc',
    entitlements: { active: {}, all: {} },
    activeSubscriptions: [],
    managementURL: null,
    requestDate: new Date(NOW).toISOString(),
  };
  if (!periodType) return info;
  const pro = {
    identifier: 'pro',
    isActive: true,
    willRenew: true,
    periodType,
    productIdentifier: 'com.scrollonward.plus.annual',
    latestPurchaseDate: '2026-12-13T12:00:00.000Z',
    expirationDate: periodType === 'TRIAL' ? '2026-12-20T12:00:00.000Z' : '2027-12-13T12:00:00.000Z',
  };
  info.entitlements = { active: { pro }, all: { pro } };
  info.activeSubscriptions = [pro.productIdentifier];
  info.managementURL = 'https://apps.apple.com/account/subscriptions';
  return info;
}

/** A stand-in for the SDK's `Purchases` object that records what it is asked. */
function fakeSdk(over: Partial<PurchasesSdkLike> = {}) {
  const calls: string[] = [];
  const bought: RcPackage[] = [];
  const sdk: PurchasesSdkLike = {
    getOfferings: async () => {
      calls.push('getOfferings');
      return rcOfferings();
    },
    purchasePackage: async (pkg) => {
      calls.push('purchasePackage');
      bought.push(pkg);
      return { customerInfo: rcInfo('TRIAL') };
    },
    restorePurchases: async () => {
      calls.push('restorePurchases');
      return rcInfo('NORMAL');
    },
    getCustomerInfo: async () => {
      calls.push('getCustomerInfo');
      return rcInfo(null);
    },
    ...over,
  };
  return { sdk, calls, bought };
}

async function failure(promise: Promise<unknown>): Promise<PurchasesError> {
  try {
    await promise;
  } catch (error) {
    if (isPurchasesError(error)) return error;
    throw error;
  }
  throw new Error('Expected the call to fail.');
}

describe('RevenueCat shapes', () => {
  it('reads a subscription period', () => {
    expect(periodDaysOf('P1Y')).toBe(365);
    expect(periodDaysOf('P1M')).toBe(30);
    expect(periodDaysOf('P3M')).toBe(90);
    expect(periodDaysOf('P1W')).toBe(7);
    expect(periodDaysOf('P3D')).toBe(3);
    expect(periodDaysOf(null)).toBe(0);
    expect(periodDaysOf('soon')).toBe(0);
  });

  it('maps offerings to ours, win-back apart', () => {
    const offerings = mapOfferings(rcOfferings());
    expect(offerings.current?.identifier).toBe('default');
    expect(offerings.current).toBe(offerings.all.default);
    expect(offerings.current?.annual).toMatchObject({
      identifier: '$rc_annual',
      packageType: 'ANNUAL',
      offeringIdentifier: 'default',
      product: { identifier: 'com.scrollonward.plus.annual', price: 59.99, priceString: '$59.99', currencyCode: 'USD', periodDays: 365, introPrice: { periodDays: 7 } },
    });
    expect(offerings.current?.monthly?.product).toMatchObject({ periodDays: 30, introPrice: { periodDays: 3 } });
    expect(offerings.all.winback.availablePackages[0]).toMatchObject({ identifier: 'winback_annual', packageType: 'CUSTOM', offeringIdentifier: 'winback', product: { introPrice: { periodDays: 7 } } });
  });

  it('gives the paywall the same words as the mock store does', () => {
    const offerings = mapOfferings(rcOfferings());
    const annual = packageForPlan(offerings, 'annual')!;
    expect(offerFromPackage(annual, { region: 'US', monthly: offerings.current!.monthly })).toMatchObject({
      id: 'annual',
      priceLabel: '$59.99 / year',
      badge: 'Save 61%',
      cta: 'Start 7-day free trial',
    });
    expect(offerFromPackage(packageForPlan(offerings, 'winback')!, { region: 'US' })).toMatchObject({ id: 'winback', cta: 'Start trial at $39.99 / year' });
  });

  it('does not call a discounted first period a free trial', () => {
    const paidIntro: RcOfferings = rcOfferings();
    paidIntro.current!.availablePackages[0] = { ...rcAnnual, product: { ...rcAnnual.product, introPrice: { price: 9.99, priceString: '$9.99', periodUnit: 'MONTH', periodNumberOfUnits: 1 } } };
    expect(mapOfferings({ current: paidIntro.current, all: {} }).current?.availablePackages[0].product.introPrice).toBeNull();
  });

  it('falls back on the package type when the product has no period', () => {
    const bare: RcOfferings = { current: { identifier: 'default', availablePackages: [{ ...rcMonthly, product: { ...rcMonthly.product, subscriptionPeriod: null, introPrice: null } }] }, all: {} };
    expect(mapOfferings(bare).current?.availablePackages[0].product).toMatchObject({ periodDays: 30, introPrice: null });
    expect(mapOfferings({ current: null, all: {} })).toEqual({ current: null, all: {} });
  });

  it('maps customer info, and the "pro" entitlement becomes the app state', () => {
    const trial = mapCustomerInfo(rcInfo('TRIAL'));
    expect(trial.entitlements.active[ENTITLEMENT_ID]).toEqual({
      identifier: 'pro',
      isActive: true,
      willRenew: true,
      periodType: 'trial',
      productIdentifier: 'com.scrollonward.plus.annual',
      latestPurchaseDate: '2026-12-13T12:00:00.000Z',
      expirationDate: '2026-12-20T12:00:00.000Z',
    });
    expect(subscriptionFromCustomerInfo(trial, { status: 'none' }, NOW)).toEqual({
      status: 'trial',
      planId: 'annual',
      startedAt: '2026-12-13T12:00:00.000Z',
      trialEndsAt: '2026-12-20T12:00:00.000Z',
    });

    const paid = mapCustomerInfo(rcInfo('NORMAL'));
    expect(paid.entitlements.active[ENTITLEMENT_ID].periodType).toBe('normal');
    expect(paid.managementURL).toBe('https://apps.apple.com/account/subscriptions');
    expect(subscriptionFromCustomerInfo(paid, { status: 'none' }, NOW)).toMatchObject({ status: 'active', planId: 'annual', renewsAt: '2027-12-13T12:00:00.000Z' });

    const none = mapCustomerInfo(rcInfo(null));
    expect(none.entitlements).toEqual({ active: {}, all: {} });
    expect(subscriptionFromCustomerInfo(none, { status: 'none' }, NOW)).toEqual({ status: 'none' });
  });
});

describe('RevenueCat errors', () => {
  it('reads a closed store sheet as cancelled, by flag or by code', () => {
    for (const error of [{ userCancelled: true, code: '1', message: 'Purchase was cancelled.' }, { code: '1' }, { code: 1 }, { code: 'PURCHASE_CANCELLED_ERROR' }]) {
      const mapped = mapPurchasesError(error);
      expect(mapped).toBeInstanceOf(PurchasesError);
      expect(mapped.code).toBe('cancelled');
      expect(mapped.userCancelled).toBe(true);
    }
  });

  it('maps the store, network and already-purchased codes', () => {
    expect(mapPurchasesError({ code: '2' }).code).toBe('store_problem');
    expect(mapPurchasesError({ code: '3' }).code).toBe('store_problem');
    expect(mapPurchasesError({ code: '5' }).code).toBe('store_problem');
    expect(mapPurchasesError({ code: '6' }).code).toBe('already_purchased');
    expect(mapPurchasesError({ code: '10' }).code).toBe('network');
    expect(mapPurchasesError({ code: 'NETWORK_ERROR' }).code).toBe('network');
    expect(mapPurchasesError({ code: '35' }).code).toBe('network');
  });

  it('calls everything else unknown, and never loses an error of ours', () => {
    expect(mapPurchasesError({ code: '999', message: 'odd' })).toMatchObject({ code: 'unknown', message: 'odd', userCancelled: false });
    expect(mapPurchasesError(new Error('boom')).code).toBe('unknown');
    expect(mapPurchasesError(null).code).toBe('unknown');
    expect(mapPurchasesError('nope').code).toBe('unknown');
    const ours = new PurchasesError('network');
    expect(mapPurchasesError(ours)).toBe(ours);
  });
});

describe('createRevenueCatPurchases', () => {
  it('lists offerings from the SDK', async () => {
    const { sdk, calls } = fakeSdk();
    const offerings = await createRevenueCatPurchases(sdk).getOfferings('AR');
    // The store account decides the storefront: the region is not passed on.
    expect(calls).toEqual(['getOfferings']);
    expect(offerings.current?.annual?.product.priceString).toBe('$59.99');
  });

  it("buys with the SDK's own package object and maps the answer", async () => {
    const { sdk, bought } = fakeSdk();
    const service = createRevenueCatPurchases(sdk);
    const offerings = await service.getOfferings('US');
    const { customerInfo } = await service.purchasePackage(packageForPlan(offerings, 'annual')!);
    expect(bought).toEqual([rcAnnual]);
    expect(bought[0]).toBe(rcAnnual);
    expect(customerInfo.entitlements.active[ENTITLEMENT_ID].periodType).toBe('trial');

    await service.purchasePackage(packageForPlan(offerings, 'winback')!);
    expect(bought[1]).toBe(rcWinback);
  });

  it('asks for the offerings first when a package was listed before a restart', async () => {
    const { sdk, calls, bought } = fakeSdk();
    const listedEarlier = packageForPlan(mapOfferings(rcOfferings()), 'monthly')!;
    await createRevenueCatPurchases(sdk).purchasePackage(listedEarlier);
    expect(calls).toEqual(['getOfferings', 'purchasePackage']);
    expect(bought[0]).toBe(rcMonthly);
  });

  it('refuses a package the store no longer sells', async () => {
    const { sdk, calls } = fakeSdk();
    const gone = { ...packageForPlan(mapOfferings(rcOfferings()), 'annual')!, identifier: 'lifetime' };
    const error = await failure(createRevenueCatPurchases(sdk).purchasePackage(gone));
    expect(error.code).toBe('store_problem');
    expect(calls).not.toContain('purchasePackage');
  });

  it('turns a cancelled purchase into a PurchasesError that is not shown', async () => {
    const { sdk } = fakeSdk({
      purchasePackage: async () => {
        throw Object.assign(new Error('Purchase was cancelled.'), { code: '1', userCancelled: true });
      },
    });
    const seen: PurchasesError[] = [];
    const service = createRevenueCatPurchases(sdk, { onError: (e) => seen.push(e) });
    const offerings = await service.getOfferings('US');
    const error = await failure(service.purchasePackage(packageForPlan(offerings, 'annual')!));
    expect(error.code).toBe('cancelled');
    expect(error.userCancelled).toBe(true);
    expect(seen).toEqual([error]);
  });

  it('maps failures of every call', async () => {
    const offline = async () => {
      throw { code: '10', message: 'offline' };
    };
    const { sdk } = fakeSdk({ getOfferings: offline, restorePurchases: offline, getCustomerInfo: offline });
    const service = createRevenueCatPurchases(sdk);
    expect((await failure(service.getOfferings('US'))).code).toBe('network');
    expect((await failure(service.restorePurchases())).code).toBe('network');
    expect((await failure(service.getCustomerInfo())).code).toBe('network');
  });

  it('restores and reads customer info through the SDK', async () => {
    const { sdk, calls } = fakeSdk();
    const service = createRevenueCatPurchases(sdk);
    expect((await service.restorePurchases()).activeSubscriptions).toEqual(['com.scrollonward.plus.annual']);
    expect((await service.getCustomerInfo()).activeSubscriptions).toEqual([]);
    expect(calls).toEqual(['restorePurchases', 'getCustomerInfo']);
  });
});
