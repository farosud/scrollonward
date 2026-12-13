import { mapCustomerInfo, mapProduct, mapPurchasesError, createRevenueCatPurchases, type PurchasesSdkLike, type RcCustomerInfo, type RcProduct } from '../revenuecat';
import { createDefaultServices, resetServices } from '../../registry';

const info = (id: string): RcCustomerInfo => ({
  originalAppUserId: id,
  entitlements: { active: {}, all: {} },
  activeSubscriptions: [],
  managementURL: null,
  requestDate: '2026-12-13T12:00:00.000Z',
});

describe('trial on Google Play', () => {
  const play: RcProduct = {
    identifier: 'so_plus_annual:annual',
    title: 'Plus',
    price: 29.99,
    priceString: '$29.99',
    currencyCode: 'USD',
    subscriptionPeriod: 'P1Y',
    introPrice: null,
    defaultOption: { freePhase: { billingPeriod: { unit: 'DAY', value: 7 } } },
  };

  it('reads the free trial from the default option when introPrice is empty', () => {
    expect(mapProduct(play, 'ANNUAL').introPrice).toEqual({ periodDays: 7, priceString: 'Free' });
  });

  it('has no trial when neither the intro price nor the default option has a free phase', () => {
    expect(mapProduct({ ...play, defaultOption: null }, 'ANNUAL').introPrice).toBeNull();
    expect(mapProduct({ ...play, defaultOption: { freePhase: null } }, 'ANNUAL').introPrice).toBeNull();
  });

  it('does not call a paid intro price a trial', () => {
    const paid = { ...play, introPrice: { price: 1.99, priceString: '$1.99', periodUnit: 'MONTH', periodNumberOfUnits: 1 }, defaultOption: null };
    expect(mapProduct(paid, 'ANNUAL').introPrice).toBeNull();
  });
});

describe('error codes', () => {
  it.each([
    ['1', 'cancelled'],
    ['2', 'store_problem'],
    ['6', 'already_purchased'],
    ['10', 'network'],
    ['20', 'store_problem'],
    ['32', 'network'],
    ['35', 'network'],
    ['999', 'unknown'],
  ])('maps %s to %s', (code, expected) => {
    expect(mapPurchasesError({ code, message: 'x' }).code).toBe(expected);
  });

  it('treats userCancelled as a cancel whatever the code', () => {
    expect(mapPurchasesError({ userCancelled: true, code: '2' }).userCancelled).toBe(true);
  });
});

describe('customer-info listener, login and logout', () => {
  function sdk(extra: Partial<PurchasesSdkLike> = {}): PurchasesSdkLike {
    return {
      getOfferings: async () => ({ current: null, all: {} }),
      purchasePackage: async () => ({ customerInfo: info('p') }),
      restorePurchases: async () => info('r'),
      getCustomerInfo: async () => info('g'),
      ...extra,
    };
  }

  it('hands mapped customer info to the listener, survives a throwing listener, and unsubscribes', () => {
    const registered: ((i: RcCustomerInfo) => void)[] = [];
    const service = createRevenueCatPurchases(
      sdk({
        addCustomerInfoUpdateListener: (l) => void registered.push(l),
        removeCustomerInfoUpdateListener: (l) => void registered.splice(registered.indexOf(l), 1),
      }),
    );
    const seen: string[] = [];
    const off = service.subscribeCustomerInfo!((i) => seen.push(i.originalAppUserId));
    const off2 = service.subscribeCustomerInfo!(() => {
      throw new Error('bad listener');
    });
    expect(() => registered.forEach((l) => l(info('u9')))).not.toThrow();
    expect(seen).toEqual(['u9']);
    off();
    off2();
    expect(registered).toHaveLength(0);
  });

  it('subscribes to nothing when the SDK has no listener', () => {
    const off = createRevenueCatPurchases(sdk()).subscribeCustomerInfo!(() => undefined);
    expect(typeof off).toBe('function');
    expect(() => off()).not.toThrow();
  });

  it('logs in and out through the SDK and maps the answer', async () => {
    const logIn = jest.fn(async (id: string) => ({ customerInfo: info(id) }));
    const logOut = jest.fn(async () => info('$RCAnonymousID:new'));
    const service = createRevenueCatPurchases(sdk({ logIn, logOut }));
    expect((await service.logIn!('user-1')).originalAppUserId).toBe('user-1');
    expect(logIn).toHaveBeenCalledWith('user-1');
    expect((await service.logOut!()).originalAppUserId).toBe('$RCAnonymousID:new');
  });

  it('maps a failed login to a PurchasesError', async () => {
    const service = createRevenueCatPurchases(
      sdk({
        logIn: async () => {
          throw { code: '10', message: 'offline' };
        },
      }),
    );
    await expect(service.logIn!('u')).rejects.toMatchObject({ name: 'PurchasesError', code: 'network' });
  });
});

describe('registry, with a key but no native module (as in Jest, Expo Go or any build without it)', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    resetServices();
  });

  it('keeps the demo store and does not throw', async () => {
    process.env.EXPO_PUBLIC_REVENUECAT_API_KEY = 'appl_not_a_real_key';
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY = 'appl_not_a_real_key';
    const { purchases } = createDefaultServices();
    expect(purchases.subscribeCustomerInfo).toBeUndefined();
    const offerings = await purchases.getOfferings('AR');
    expect(offerings.current?.annual?.product.priceString).toBe('$29.99');
  });
});

describe('mapCustomerInfo', () => {
  it('keeps the pro entitlement', () => {
    const rc = info('u');
    rc.entitlements.active.pro = rc.entitlements.all.pro = {
      identifier: 'pro',
      isActive: true,
      willRenew: true,
      periodType: 'TRIAL',
      productIdentifier: 'so_plus_annual',
      latestPurchaseDate: '2026-12-13T12:00:00.000Z',
      expirationDate: '2026-12-20T12:00:00.000Z',
    };
    expect(mapCustomerInfo(rc).entitlements.active.pro).toMatchObject({ isActive: true, periodType: 'trial' });
  });
});
