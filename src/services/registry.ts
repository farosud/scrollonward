/**
 * The one place that decides which implementation backs each service.
 * To swap a mock for a real one, change `createDefaultServices` (or call
 * `setServices({ purchases: realPurchases })` at startup or in a test).
 */
import { Platform } from 'react-native';

import { createMockAnalytics, mockContent, mockImageGen, mockIntent, mockPlaces, mockPurchases } from './mocks';
import type { Services } from './types';
import { createUnfurlService, mockUnfurl } from './unfurl/service';

export function createDefaultServices(): Services {
  return {
    intent: mockIntent,
    // The only real service so far. EXPO_PUBLIC_UNFURL=mock keeps the demo fully offline.
    // In a browser only CORS-friendly oEmbed is called; every other link gets the URL-only card.
    unfurl:
      process.env.EXPO_PUBLIC_UNFURL === 'mock'
        ? mockUnfurl
        : createUnfurlService({ corsLimited: Platform.OS === 'web' }),
    content: mockContent,
    places: mockPlaces,
    imageGen: mockImageGen,
    purchases: mockPurchases,
    analytics: createMockAnalytics(),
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
