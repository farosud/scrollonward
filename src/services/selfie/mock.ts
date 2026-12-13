/**
 * The mock selfie service: no camera, no upload, no model. A "photo" is an id
 * and a time; the pictures are the bundled future-you art for the user's goals,
 * the same ones every time.
 *
 * Scenarios (EXPO_PUBLIC_SELFIE_MOCK, read by the registry):
 *   ok       the default
 *   flaky    the first generation of a session fails with a network error that
 *            a retry gets past
 *   no_face  every generation says it found no face
 *   slow     generation takes four times as long
 */
import { futureYouArt, futureYouPicks } from './art';
import { MIN_SELFIE_PHOTOS, SelfieError, type SelfieService } from './types';

export type SelfieScenario = 'ok' | 'flaky' | 'no_face' | 'slow';

export const SELFIE_SCENARIOS: readonly SelfieScenario[] = ['ok', 'flaky', 'no_face', 'slow'];

/** Anything that is not a known scenario is `ok`. */
export function parseSelfieScenario(value: string | undefined): SelfieScenario {
  const wanted = (value ?? '').trim().toLowerCase();
  return SELFIE_SCENARIOS.find((s) => s === wanted) ?? 'ok';
}

export const MOCK_CAPTURE_DELAY_MS = 180;
export const MOCK_GENERATE_DELAY_MS = 1400;

export type MockSelfieOptions = {
  now?: () => number;
  /** The shutter. 0 answers without a timer, for tests. */
  captureDelayMs?: number;
  generateDelayMs?: number;
  scenario?: SelfieScenario;
};

export function createMockSelfie(options: MockSelfieOptions = {}): SelfieService {
  const now = options.now ?? Date.now;
  const scenario = options.scenario ?? 'ok';
  const captureDelayMs = options.captureDelayMs ?? MOCK_CAPTURE_DELAY_MS;
  const generateDelayMs = (options.generateDelayMs ?? MOCK_GENERATE_DELAY_MS) * (scenario === 'slow' ? 4 : 1);

  const wait = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

  let taken = 0;
  /** `flaky` fails once per service, which is once per run of the app. */
  let failedOnce = false;

  return {
    async capturePhoto({ source }) {
      await wait(captureDelayMs);
      taken += 1;
      return { photo: { id: `selfie-${taken}`, source, takenAt: new Date(now()).toISOString() } };
    },

    async removePhoto() {
      // Nothing was stored.
    },

    async generateFutureYou({ photos, goalIds }) {
      await wait(generateDelayMs);
      if (photos.length < MIN_SELFIE_PHOTOS) throw new SelfieError('too_few_photos');
      if (scenario === 'no_face') throw new SelfieError('no_face');
      if (scenario === 'flaky' && !failedOnce) {
        failedOnce = true;
        throw new SelfieError('network');
      }
      return {
        results: futureYouPicks(goalIds).map((goalId) => ({ goalId, image: futureYouArt(goalId) })),
        generatedAt: new Date(now()).toISOString(),
      };
    },
  };
}
