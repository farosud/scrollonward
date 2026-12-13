/** Mock implementations. No network, no keys. */
import { STRETCH, makeFeedItem } from '@/src/data/feed';
import { match } from '@/src/data/taxonomy';
import { dropSignal } from '@/src/domain';

import { mockImages } from './images';
import { mockSubscriptions } from './subscriptions';
import type { AnalyticsService, ContentService, ImageGenService, IntentService, PlacesService, PurchasesService } from './types';

export const mockIntent: IntentService = {
  async chipsForDrop(drop) {
    const found = match(dropSignal(drop), 3);
    const top = found[0];
    if (!top || top.confidence < 0.5) {
      return { chips: found.map((m) => ({ goalId: m.goal.id, confidence: m.confidence })), band: 'low', question: 'What do you want from this?' };
    }
    const chips = found.filter((m) => m.score >= top.score * 0.35).map((m) => ({ goalId: m.goal.id, confidence: m.confidence }));
    return { chips, band: top.confidence >= 0.8 ? 'high' : 'medium' };
  },
};

export const mockContent: ContentService = {
  async feedPage({ goalIds, cursor = 0, limit = STRETCH, local = true }) {
    const items = Array.from({ length: limit }, (_, k) => makeFeedItem(cursor + k, goalIds, { local }));
    return { items, nextCursor: cursor + limit };
  },
};

export const mockPlaces: PlacesService = {
  async nearby({ goalId, city, limit = 3 }) {
    const where = city.trim() || 'your city';
    return ['Studio Compás (demo)', 'Club del Barrio (demo)', 'Taller Abierto (demo)'].slice(0, limit).map((name, i) => ({
      name,
      what: 'Beginner class',
      when: ['Thursday 20:00', 'Saturday 11:00', 'Tuesday 19:00'][i],
      where,
      km: 1.2 + i * 1.4,
      rating: 4.8 - i * 0.1,
      perk: 'First class free',
      planTitle: `Try a beginner class at ${name} (${goalId})`,
    }));
  },
};

export const mockImageGen: ImageGenService = {
  futureYou: ({ goalIds }) => mockImages.generateFutureYou(goalIds),
};

export const mockPurchases: PurchasesService = {
  offerings: (region) => ({ packages: mockSubscriptions.getOffers(region), winback: mockSubscriptions.getWinbackOffer(region) }),
  purchase: (plan, region) => mockSubscriptions.purchase(plan, region),
  restore: () => mockSubscriptions.restore(),
};

/** Logs to the console in development only. Never sends anything anywhere. */
export function createMockAnalytics(log: (...args: unknown[]) => void = console.log): AnalyticsService {
  return {
    track(event, props) {
      if (__DEV__) log('[analytics]', event, props ?? {});
    },
  };
}
