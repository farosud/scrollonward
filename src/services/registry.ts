/**
 * The one place that decides which implementation backs each service.
 * To swap a mock for a real one, change `createDefaultServices` (or call
 * `setServices({ purchases: realPurchases })` at startup or in a test).
 * It is also the only place that reads the env switches of the mocks.
 */
import { Platform } from 'react-native';

import { createEngineServices } from '@/src/engine/service';

import { createFeedText } from './ai/feedText';
import { aiEnabled, createAiService } from './ai/select';
import { createAnalytics } from './analytics/adapters';
import { createBackendService } from './backend/service';
import { createIntentService } from './intent/service';
import { mockContent, mockPlaces } from './mocks';
import { createMockPurchases, parsePurchasesScenario } from './purchases/mock';
import { createMockSelfie, parseSelfieScenario } from './selfie/mock';
import { getSupabase } from './supabase/client';
import type { Services } from './types';
import { createUnfurlService, mockUnfurl } from './unfurl/service';

export function createDefaultServices(): Services {
  // Lessons and places go live only when their key is set; with no keys nothing touches the network.
  const engine = createEngineServices({
    env: {
      EXPO_PUBLIC_YOUTUBE_API_KEY: process.env.EXPO_PUBLIC_YOUTUBE_API_KEY,
      EXPO_PUBLIC_GOOGLE_PLACES_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY,
    },
    // Tips and recaps read AI text from the `ai` service below, from memory only: the feed never waits for it.
    text: createFeedText(() => getServices().ai),
    fallbackContent: mockContent,
    fallbackPlaces: mockPlaces,
  });
  return {
    // Gemini, behind the `ai` Supabase Edge Function, only when EXPO_PUBLIC_AI_ENABLED is on and the
    // Supabase env is set. Otherwise the local scorer and mock copy: no client is built, no network.
    // The Gemini key is never in the app: it is a secret of the function.
    ai: createAiService({ enabled: aiEnabled(process.env.EXPO_PUBLIC_AI_ENABLED), client: getSupabase }),
    // Chips for a drop come from `ai` above, whichever it is.
    intent: createIntentService(() => getServices().ai),
    // EXPO_PUBLIC_UNFURL=mock keeps the demo fully offline.
    // In a browser only CORS-friendly oEmbed is called; every other link gets the URL-only card.
    unfurl:
      process.env.EXPO_PUBLIC_UNFURL === 'mock'
        ? mockUnfurl
        : createUnfurlService({ corsLimited: Platform.OS === 'web' }),
    content: engine.content,
    places: engine.places,
    // A simulated camera and the bundled future-you art. EXPO_PUBLIC_SELFIE_MOCK = ok | flaky | no_face | slow.
    // The real adapter (an image API behind an Edge Function) is described in selfie/types.ts.
    selfie: createMockSelfie({ scenario: parseSelfieScenario(process.env.EXPO_PUBLIC_SELFIE_MOCK) }),
    // The mock store. EXPO_PUBLIC_PURCHASES_MOCK = ok | restorable | cancel | error.
    // RevenueCat goes here, and only once BOTH exist: the native SDK (a dev build with
    // react-native-purchases, configured at startup) and EXPO_PUBLIC_REVENUECAT_API_KEY:
    //   purchases: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY ? createRevenueCatPurchases(Purchases) : createMockPurchases(...)
    // See purchases/revenuecat.ts. Until then a key on its own changes nothing.
    purchases: createMockPurchases({ scenario: parsePurchasesScenario(process.env.EXPO_PUBLIC_PURCHASES_MOCK) }),
    // EXPO_PUBLIC_ANALYTICS = console | off. Unset: console lines in development, nothing in a production build.
    // PostHog goes here the same way: createPostHogAnalytics(client), see analytics/posthog.ts.
    analytics: createAnalytics(process.env.EXPO_PUBLIC_ANALYTICS, __DEV__),
    // Local-only (a no-op) unless both EXPO_PUBLIC_SUPABASE_ env vars are set.
    backend: createBackendService(),
  };
}

let current: Services | null = null;

export function getServices(): Services {
  return (current ??= createDefaultServices());
}

export function setServices(overrides: Partial<Services>): void {
  current = { ...getServices(), ...overrides };
}

export function resetServices(): void {
  current = null;
}
