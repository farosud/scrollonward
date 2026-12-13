import { createMockPurchases } from '../mock';
import type { RcCustomerInfo, RcOfferings } from '../revenuecat';
import { forcesMock, keyFor, selectPurchases, type ConfigurableSdk, type PurchasesEnv, type PurchasesRuntime } from '../select';

const NATIVE: PurchasesRuntime = { platform: 'ios', expoGo: false, hasWindow: true, nativeModule: true };
const ANDROID: PurchasesRuntime = { ...NATIVE, platform: 'android' };
const WEB: PurchasesRuntime = { platform: 'web', expoGo: false, hasWindow: true, nativeModule: true };

const info: RcCustomerInfo = {
  originalAppUserId: 'u1',
  entitlements: { active: {}, all: {} },
  activeSubscriptions: [],
  managementURL: null,
  requestDate: '2026-12-13T12:00:00.000Z',
};

function fakeSdk(over: Partial<ConfigurableSdk> = {}) {
  const configure = jest.fn();
  const listeners = new Set<(i: RcCustomerInfo) => void>();
  const sdk: ConfigurableSdk = {
    configure,
    getOfferings: async () => ({ current: null, all: {} }) as RcOfferings,
    purchasePackage: async () => ({ customerInfo: info }),
    restorePurchases: async () => info,
    getCustomerInfo: async () => info,
    addCustomerInfoUpdateListener: (l) => void listeners.add(l),
    removeCustomerInfoUpdateListener: (l) => void listeners.delete(l),
    ...over,
  };
  return { sdk, configure, listeners };
}

function choose(env: PurchasesEnv, runtime: PurchasesRuntime, sdk: ConfigurableSdk | null | (() => never) = fakeSdk().sdk) {
  const warn = jest.fn();
  const loadSdk = typeof sdk === 'function' ? sdk : () => sdk;
  const choice = selectPurchases({ env, runtime, loadSdk, createMock: () => createMockPurchases({ delayMs: 0 }), warn });
  return { choice, warn };
}

describe('keyFor', () => {
  it('prefers the platform key and falls back to the shared one', () => {
    expect(keyFor('ios', { iosKey: 'appl_x', apiKey: 'appl_y' })).toEqual({ key: 'appl_x' });
    expect(keyFor('ios', { apiKey: 'appl_y' })).toEqual({ key: 'appl_y' });
    expect(keyFor('android', { androidKey: ' goog_a ' })).toEqual({ key: 'goog_a' });
    expect(keyFor('web', { webKey: 'rcb_w' })).toEqual({ key: 'rcb_w' });
  });

  it('accepts a Test Store key on every platform', () => {
    for (const platform of ['ios', 'android', 'web']) expect(keyFor(platform, { apiKey: 'test_abc' })).toEqual({ key: 'test_abc' });
  });

  it('refuses a key of another platform and any secret key', () => {
    expect(keyFor('ios', { apiKey: 'goog_x' })).toEqual({ key: null, reason: 'bad_key' });
    expect(keyFor('web', { apiKey: 'appl_x' })).toEqual({ key: null, reason: 'bad_key' });
    expect(keyFor('ios', { apiKey: 'sk_secret' })).toEqual({ key: null, reason: 'bad_key' });
    expect(keyFor('android', { androidKey: 'sk_secret', apiKey: 'goog_ok' })).toEqual({ key: null, reason: 'bad_key' });
  });

  it('has no key when nothing is set, or on an unknown platform', () => {
    expect(keyFor('ios', {})).toEqual({ key: null, reason: 'no_key' });
    expect(keyFor('ios', { apiKey: '   ' })).toEqual({ key: null, reason: 'no_key' });
    expect(keyFor('windows', { apiKey: 'test_x' })).toEqual({ key: null, reason: 'no_key' });
  });
});

describe('forcesMock', () => {
  it('is true only for a known scenario', () => {
    expect(forcesMock('ok')).toBe(true);
    expect(forcesMock(' Cancel ')).toBe(true);
    expect(forcesMock('nonsense')).toBe(false);
    expect(forcesMock(undefined)).toBe(false);
  });
});

describe('selectPurchases', () => {
  it('uses RevenueCat with a valid key on a native runtime, configuring it once with that key', () => {
    const { sdk, configure } = fakeSdk();
    const { choice, warn } = choose({ iosKey: 'appl_key' }, NATIVE, sdk);
    expect(choice.source).toBe('revenuecat');
    expect(choice.reason).toBe('revenuecat');
    expect(configure).toHaveBeenCalledTimes(1);
    expect(configure).toHaveBeenCalledWith({ apiKey: 'appl_key' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('picks the key by platform', () => {
    const { sdk, configure } = fakeSdk();
    choose({ iosKey: 'appl_i', androidKey: 'goog_a', webKey: 'rcb_w' }, ANDROID, sdk);
    expect(configure).toHaveBeenCalledWith({ apiKey: 'goog_a' });
    const web = fakeSdk();
    choose({ iosKey: 'appl_i', androidKey: 'goog_a', webKey: 'rcb_w' }, WEB, web.sdk);
    expect(web.configure).toHaveBeenCalledWith({ apiKey: 'rcb_w' });
  });

  it('uses the demo store with no key, without loading the SDK', () => {
    const loadSdk = jest.fn();
    const choice = selectPurchases({ env: {}, runtime: NATIVE, loadSdk, createMock: () => createMockPurchases({ delayMs: 0 }) });
    expect(choice).toMatchObject({ source: 'mock', reason: 'no_key' });
    expect(loadSdk).not.toHaveBeenCalled();
  });

  it('lets an explicit mock scenario win over a key', () => {
    const { sdk, configure } = fakeSdk();
    const { choice } = choose({ iosKey: 'appl_key', mock: 'cancel' }, NATIVE, sdk);
    expect(choice).toMatchObject({ source: 'mock', reason: 'forced_mock' });
    expect(configure).not.toHaveBeenCalled();
  });

  it('keeps the demo store in Expo Go, even with a key', () => {
    const { sdk, configure } = fakeSdk();
    const { choice, warn } = choose({ iosKey: 'appl_key' }, { ...NATIVE, expoGo: true, nativeModule: false }, sdk);
    expect(choice).toMatchObject({ source: 'mock', reason: 'expo_go' });
    expect(configure).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('lets Expo Go use RevenueCat only when opted in, and only with a Test Store key', () => {
    const goRuntime = { ...NATIVE, expoGo: true, nativeModule: false };
    expect(choose({ apiKey: 'test_k', expoGo: '1' }, goRuntime).choice.source).toBe('revenuecat');
    expect(choose({ apiKey: 'test_k' }, goRuntime).choice.reason).toBe('expo_go');
    expect(choose({ iosKey: 'appl_k', expoGo: '1' }, goRuntime).choice.reason).toBe('expo_go');
  });

  it('keeps the demo store when the native module is not in the build', () => {
    const { choice } = choose({ iosKey: 'appl_key' }, { ...NATIVE, nativeModule: false });
    expect(choice).toMatchObject({ source: 'mock', reason: 'no_native_module' });
  });

  it('keeps the demo store in the static web render, where there is no window', () => {
    const { choice } = choose({ webKey: 'rcb_w' }, { ...WEB, hasWindow: false });
    expect(choice).toMatchObject({ source: 'mock', reason: 'server_render' });
  });

  it('does not need a native module on web', () => {
    expect(choose({ webKey: 'rcb_w' }, { ...WEB, nativeModule: false }).choice.source).toBe('revenuecat');
  });

  it('keeps the demo store, with a warning, for a key of the wrong kind', () => {
    const { choice, warn } = choose({ apiKey: 'sk_oops' }, NATIVE);
    expect(choice).toMatchObject({ source: 'mock', reason: 'bad_key' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('sk_oops');
  });

  it('keeps the demo store when the SDK is missing, throws on load, or fails to configure', () => {
    expect(choose({ iosKey: 'appl_k' }, NATIVE, null).choice.reason).toBe('sdk_missing');
    const boom = () => {
      throw new Error('no module');
    };
    expect(choose({ iosKey: 'appl_k' }, NATIVE, boom).choice.reason).toBe('sdk_missing');
    const bad = fakeSdk({
      configure: () => {
        throw new Error('bad key');
      },
    });
    const { choice, warn } = choose({ iosKey: 'appl_k' }, NATIVE, bad.sdk);
    expect(choice).toMatchObject({ source: 'mock', reason: 'configure_failed' });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('appl_k');
  });

  it('gives a working demo store whenever it falls back', async () => {
    const { choice } = choose({}, NATIVE);
    const offerings = await choice.service.getOfferings('US');
    expect(offerings.current?.availablePackages.length).toBeGreaterThan(0);
    expect(choice.service.subscribeCustomerInfo).toBeUndefined();
  });

  it('hands the customer-info listener of the SDK to the service and stops on unsubscribe', () => {
    const { sdk, listeners } = fakeSdk();
    const { choice } = choose({ iosKey: 'appl_k' }, NATIVE, sdk);
    const seen: string[] = [];
    const off = choice.service.subscribeCustomerInfo!((i) => seen.push(i.originalAppUserId));
    expect(listeners.size).toBe(1);
    listeners.forEach((l) => l(info));
    expect(seen).toEqual(['u1']);
    off();
    expect(listeners.size).toBe(0);
  });
});
