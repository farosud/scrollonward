/**
 * Which store backs `purchases`: RevenueCat or the demo store. Pure: everything
 * from the outside (env, runtime facts, the SDK loader) is passed in, so the
 * decision is tested without the SDK. The registry calls `selectPurchases` once.
 *
 * RevenueCat is chosen only when ALL of these hold; any other case is the demo
 * store, quietly, and never a crash:
 *   - `EXPO_PUBLIC_PURCHASES_MOCK` is not set to a scenario (setting one forces the demo store);
 *   - a public SDK key for this platform is set, and looks like one (see `keyFor`);
 *   - not the static web render on a server;
 *   - not Expo Go (unless opted in with a Test Store key, see `EXPO_PUBLIC_REVENUECAT_EXPO_GO`);
 *   - on iOS and Android, the native module is in the binary (a development build);
 *   - `react-native-purchases` loads and `configure` does not throw.
 *
 * A fallback happens here, at startup, and never later: once RevenueCat is chosen
 * its errors are shown as errors. A failed purchase must never turn into a fake one.
 */
import type { PurchasesService } from './types';
import { createRevenueCatPurchases, type PurchasesSdkLike } from './revenuecat';

export type PurchasesEnv = {
  /** EXPO_PUBLIC_PURCHASES_MOCK. */
  mock?: string;
  /** EXPO_PUBLIC_REVENUECAT_API_KEY: one key for every platform (a Test Store key does). */
  apiKey?: string;
  iosKey?: string;
  androidKey?: string;
  /** The Web Billing public key (`rcb_`). */
  webKey?: string;
  /** EXPO_PUBLIC_REVENUECAT_EXPO_GO: "1" lets Expo Go use RevenueCat's simulated store with a `test_` key. */
  expoGo?: string;
};

export type PurchasesRuntime = {
  platform: string;
  /** Running inside the Expo Go app. */
  expoGo: boolean;
  /** False during the static web render in Node. */
  hasWindow: boolean;
  /** The RevenueCat native module is in this binary (iOS and Android). */
  nativeModule: boolean;
};

/** What `react-native-purchases`' default export offers beyond `PurchasesSdkLike`. */
export type ConfigurableSdk = PurchasesSdkLike & {
  configure(configuration: { apiKey: string }): void;
};

export type PurchasesReason =
  | 'revenuecat'
  | 'forced_mock'
  | 'no_key'
  | 'bad_key'
  | 'server_render'
  | 'expo_go'
  | 'no_native_module'
  | 'sdk_missing'
  | 'configure_failed';

export type PurchasesChoice = { service: PurchasesService; source: 'revenuecat' | 'mock'; reason: PurchasesReason };

export type SelectDeps = {
  env: PurchasesEnv;
  runtime: PurchasesRuntime;
  /** Loads `react-native-purchases`; null when it is not there or will not load. */
  loadSdk: () => ConfigurableSdk | null;
  createMock: () => PurchasesService;
  /** Told the reason whenever the demo store was chosen although a key was set. Never given a key. */
  warn?: (message: string) => void;
};

const SCENARIOS = ['ok', 'restorable', 'cancel', 'error'];

/** What a key for each platform starts with. `test_` is RevenueCat's Test Store, valid everywhere. */
const PREFIXES: Record<'ios' | 'android' | 'web', readonly string[]> = {
  ios: ['appl_', 'test_'],
  android: ['goog_', 'test_'],
  web: ['rcb_', 'test_'],
};

const clean = (value: string | undefined) => (value ?? '').trim();

export type KeyResult = { key: string } | { key: null; reason: 'no_key' | 'bad_key' };

/**
 * The key for this platform: its own variable first, then the shared one. A key
 * of another platform, or a secret one (`sk_`, which must never be in an app),
 * is refused rather than handed to the SDK.
 */
export function keyFor(platform: string, env: PurchasesEnv): KeyResult {
  const p = platform === 'ios' || platform === 'android' || platform === 'web' ? platform : null;
  if (!p) return { key: null, reason: 'no_key' };
  const own = p === 'ios' ? env.iosKey : p === 'android' ? env.androidKey : env.webKey;
  const key = clean(own) || clean(env.apiKey);
  if (!key) return { key: null, reason: 'no_key' };
  return PREFIXES[p].some((prefix) => key.startsWith(prefix)) ? { key } : { key: null, reason: 'bad_key' };
}

/** True when the value names one of the demo store's scenarios. */
export function forcesMock(value: string | undefined): boolean {
  return SCENARIOS.includes(clean(value).toLowerCase());
}

export function selectPurchases(deps: SelectDeps): PurchasesChoice {
  const { env, runtime } = deps;
  const mock = (reason: PurchasesReason, say?: string): PurchasesChoice => {
    if (say) deps.warn?.(say);
    return { service: deps.createMock(), source: 'mock', reason };
  };

  if (forcesMock(env.mock)) return mock('forced_mock');

  const found = keyFor(runtime.platform, env);
  if (found.key === null) {
    return found.reason === 'bad_key'
      ? mock('bad_key', 'RevenueCat key ignored: it is not a public SDK key for this platform. Using the demo store.')
      : mock('no_key');
  }
  const key = found.key;

  if (runtime.platform === 'web' && !runtime.hasWindow) return mock('server_render');

  if (runtime.expoGo) {
    const optedIn = ['1', 'true'].includes(clean(env.expoGo).toLowerCase()) && key.startsWith('test_');
    if (!optedIn) return mock('expo_go', 'RevenueCat needs a development build; Expo Go uses the demo store.');
  } else if (runtime.platform !== 'web' && !runtime.nativeModule) {
    return mock('no_native_module', 'The RevenueCat native module is not in this build. Using the demo store.');
  }

  let sdk: ConfigurableSdk | null = null;
  try {
    sdk = deps.loadSdk();
  } catch {
    sdk = null;
  }
  if (!sdk) return mock('sdk_missing', 'react-native-purchases could not be loaded. Using the demo store.');

  try {
    sdk.configure({ apiKey: key });
  } catch {
    return mock('configure_failed', 'RevenueCat could not start. Using the demo store.');
  }
  return { service: createRevenueCatPurchases(sdk), source: 'revenuecat', reason: 'revenuecat' };
}
