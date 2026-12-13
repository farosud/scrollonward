/**
 * Mock implementations of intent, content and places. No network, no keys.
 * The purchases, selfie and analytics mocks live in their own folders.
 */
import { STRETCH, makeFeedItem } from '@/src/data/feed';
import type { Drop, DropInput } from '@/src/domain';

import { createLocalAiService, scorerInput } from './ai/local';
import type { GuessInput } from './intent/guess';
import { aiInputFor, createIntentService } from './intent/service';
import type { ContentService, IntentService, PlacesService } from './types';

/** What a drop gives the guesser to read. A link is read field by field: a title outweighs a slug or a handle. */
export function guessInputFor(drop: Drop | DropInput): GuessInput {
  return scorerInput(aiInputFor(drop));
}

const localAi = createLocalAiService();

/** Chips from the pure scorer in `intent/guess.ts`, whatever the registry holds. With nothing to go on it asks instead of guessing. */
export const mockIntent: IntentService = createIntentService(() => localAi);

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
