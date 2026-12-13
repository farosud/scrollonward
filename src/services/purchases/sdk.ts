/**
 * The only file that touches `react-native-purchases` at runtime, and only when
 * asked: nothing here runs at import time, so a build without the native module,
 * Expo Go and the static web render all load this file safely.
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { NativeModules, Platform } from 'react-native';
import type RnPurchases from 'react-native-purchases';

import type { ConfigurableSdk, PurchasesRuntime } from './select';

/**
 * Compile-time proof that the real SDK has the shape the adapter reads (types
 * only, erased at build time): a change in a new SDK version fails the typecheck here.
 */
type SdkContract = ConfigurableSdk;
export type RealSdkMatchesAdapter = typeof RnPurchases extends SdkContract ? true : never;
export const REAL_SDK_MATCHES_ADAPTER: RealSdkMatchesAdapter = true;

/** Guarded, lazy `require`: null when the package is missing or throws while loading. */
export function loadPurchasesSdk(): ConfigurableSdk | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-purchases') as { default?: unknown } | undefined;
    const sdk = (mod?.default ?? mod) as Partial<ConfigurableSdk> | undefined;
    return sdk && typeof sdk.configure === 'function' ? (sdk as ConfigurableSdk) : null;
  } catch {
    return null;
  }
}

export function currentRuntime(): PurchasesRuntime {
  return {
    platform: Platform.OS,
    expoGo: Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
    hasWindow: typeof window !== 'undefined',
    nativeModule: Platform.OS === 'web' || !!(NativeModules as Record<string, unknown>).RNPurchases,
  };
}
