/* global jest */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Tests never talk to a real backend, whatever the shell or a local .env has set:
// with these unset the registry's backend is the local-only no-op. A test that wants
// a configured backend sets them itself (src/services/backend/__tests__/client.test.ts).
delete process.env.EXPO_PUBLIC_SUPABASE_URL;
delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// The mock store and the mock selfie service run their default scenario ("ok"), whatever the shell
// has set, and analytics sends nothing, so the suite prints no "[analytics]" lines. A test that
// wants a scenario or wants to see events builds the service itself and hands it to `setServices`.
delete process.env.EXPO_PUBLIC_PURCHASES_MOCK;
delete process.env.EXPO_PUBLIC_SELFIE_MOCK;
process.env.EXPO_PUBLIC_ANALYTICS = 'off';

// No real RevenueCat in tests, whatever keys the shell has: the registry gives the demo store.
delete process.env.EXPO_PUBLIC_REVENUECAT_API_KEY;
delete process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
delete process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
delete process.env.EXPO_PUBLIC_REVENUECAT_WEB_API_KEY;
delete process.env.EXPO_PUBLIC_REVENUECAT_EXPO_GO;
delete process.env.EXPO_PUBLIC_SELFIE_REMOTE;
