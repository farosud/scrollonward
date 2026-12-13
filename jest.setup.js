/* global jest */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Tests never talk to a real backend, whatever the shell or a local .env has set:
// with these unset the registry's backend is the local-only no-op. A test that wants
// a configured backend sets them itself (src/services/backend/__tests__/client.test.ts).
delete process.env.EXPO_PUBLIC_SUPABASE_URL;
delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
