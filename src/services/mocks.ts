/** Mock implementations. No network, no keys. */
import { STRETCH, makeFeedItem } from '@/src/data/feed';
import type { Drop, DropInput } from '@/src/domain';

import { mockImages } from './images';
import { guessGoals, type GuessInput } from './intent/guess';
import { mockSubscriptions } from './subscriptions';
import type { AnalyticsService, ContentService, ImageGenService, IntentService, PlacesService, PurchasesService } from './types';

/** What a drop gives the guesser to read. A link is read field by field: a title outweighs a slug or a handle. */
export function guessInputFor(drop: Drop | DropInput): GuessInput {
  switch (drop.kind) {
    case 'link':
      return { url: drop.url, title: drop.title, description: drop.description, author: drop.author };
    case 'photo':
      return { text: drop.labels.join(', ') };
    case 'text':
      return { text: drop.text };
    case 'voice':
      return { text: drop.transcript };
  }
}

/** Chips from the pure scorer in `intent/guess.ts`. With nothing to go on it asks instead of guessing. */
export const mockIntent: IntentService = {
  async chipsForDrop(drop) {
    const guess = guessGoals(guessInputFor(drop));
    return {
      chips: guess.goals.map((g) => ({ goalId: g.goalId, confidence: g.confidence })),
      band: guess.confidence,
      note: guess.note,
      question: guess.confidence === 'low' ? 'What do you want from this?' : undefined,
    };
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
