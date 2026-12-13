import { GOALS } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import type { GoalId } from '@/src/types';

import { FUTURE_YOU_DEFAULT_GOALS, futureYouArt, futureYouPicks, hasFutureYouArt } from '../art';
import { MOCK_CAPTURE_DELAY_MS, MOCK_GENERATE_DELAY_MS, createMockSelfie, parseSelfieScenario, type SelfieScenario } from '../mock';
import { MAX_SELFIE_PHOTOS, MIN_SELFIE_PHOTOS, SELFIE_MESSAGES, SelfieError, toSelfieError, type SelfiePhoto } from '../types';

const NOW = Date.parse('2026-12-13T12:00:00.000Z');

const photo = (n: number): SelfiePhoto => ({ id: `p${n}`, source: 'camera', takenAt: new Date(NOW).toISOString() });
const TWO = [photo(1), photo(2)];

/** A service that answers at once, on a fixed clock. */
const instant = (scenario: SelfieScenario = 'ok') => createMockSelfie({ scenario, captureDelayMs: 0, generateDelayMs: 0, now: () => NOW });

async function failure(promise: Promise<unknown>): Promise<SelfieError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SelfieError) return error;
    throw error;
  }
  throw new Error('Expected the call to fail.');
}

describe('future-you art', () => {
  it('has a picture for the goals that had one before', () => {
    expect(futureYouArt('tango')).toBe(Images.fy_tango);
    expect(futureYouArt('paris')).toBe(Images.fy_paris);
    expect(futureYouArt('run')).toBe(Images.fy_run);
    expect(futureYouArt('hike')).toBe(Images.fy_mountains);
    for (const goal of GOALS) {
      expect(hasFutureYouArt(goal.id)).toBe(!!goal.fy);
      expect(futureYouArt(goal.id)).toBe(goal.fy ?? Images.fy_tango);
    }
  });

  it("picks the user's own goals that have art, in board order, at most four", () => {
    const withArt = GOALS.filter((g) => g.fy).map((g) => g.id);
    const without = GOALS.find((g) => !g.fy)?.id;
    expect(futureYouPicks(['run', 'tango'])).toEqual(['run', 'tango']);
    expect(futureYouPicks(['run', 'run', 'tango'])).toEqual(['run', 'tango']);
    expect(futureYouPicks(withArt).length).toBeLessThanOrEqual(4);
    if (without) expect(futureYouPicks([without, 'hike'])).toEqual(['hike']);
  });

  it('falls back on the four samples when no goal has art', () => {
    const without = GOALS.filter((g) => !g.fy).map((g) => g.id);
    expect(futureYouPicks([])).toEqual(['tango', 'paris', 'run', 'hike']);
    expect(futureYouPicks(without)).toEqual([...FUTURE_YOU_DEFAULT_GOALS]);
  });
});

describe('the mock selfie service', () => {
  it('takes photos that carry an id, a source and a time, and no pixels', async () => {
    const service = instant();
    const first = await service.capturePhoto({ source: 'camera' });
    const second = await service.capturePhoto({ source: 'library' });
    expect(first.photo).toEqual({ id: 'selfie-1', source: 'camera', takenAt: '2026-12-13T12:00:00.000Z' });
    expect(second.photo).toEqual({ id: 'selfie-2', source: 'library', takenAt: '2026-12-13T12:00:00.000Z' });
    await expect(service.removePhoto(first.photo.id)).resolves.toBeUndefined();
  });

  it('makes one picture per goal, from the bundled art', async () => {
    const goalIds: GoalId[] = ['run', 'tango'];
    const { results, generatedAt } = await instant().generateFutureYou({ photos: TWO, goalIds, attempt: 1 });
    expect(results).toEqual([
      { goalId: 'run', image: Images.fy_run },
      { goalId: 'tango', image: Images.fy_tango },
    ]);
    expect(generatedAt).toBe('2026-12-13T12:00:00.000Z');
  });

  it('makes the four samples for a board with no art of its own', async () => {
    const { results } = await instant().generateFutureYou({ photos: TWO, goalIds: [], attempt: 1 });
    expect(results.map((r) => r.goalId)).toEqual(['tango', 'paris', 'run', 'hike']);
    expect(results.map((r) => r.image)).toEqual([Images.fy_tango, Images.fy_paris, Images.fy_run, Images.fy_mountains]);
  });

  it('asks for two photos or more', async () => {
    expect(MIN_SELFIE_PHOTOS).toBe(2);
    expect(MAX_SELFIE_PHOTOS).toBe(4);
    const error = await failure(instant().generateFutureYou({ photos: [photo(1)], goalIds: ['run'], attempt: 1 }));
    expect(error.code).toBe('too_few_photos');
    expect(error.retryable).toBe(false);
    expect(error.message).toBe(SELFIE_MESSAGES.too_few_photos);
  });

  it('flaky: fails once with a network error that a retry gets past', async () => {
    const service = instant('flaky');
    const error = await failure(service.generateFutureYou({ photos: TWO, goalIds: ['run'], attempt: 1 }));
    expect(error.code).toBe('network');
    expect(error.retryable).toBe(true);

    const second = await service.generateFutureYou({ photos: TWO, goalIds: ['run'], attempt: 2 });
    expect(second.results).toEqual([{ goalId: 'run', image: Images.fy_run }]);
    // Only the first one of a run fails.
    await expect(service.generateFutureYou({ photos: TWO, goalIds: ['run'], attempt: 1 })).resolves.toBeTruthy();
  });

  it('no_face: every generation says so, and trying again does not help', async () => {
    const service = instant('no_face');
    for (const attempt of [1, 2, 3]) {
      const error = await failure(service.generateFutureYou({ photos: TWO, goalIds: ['run'], attempt }));
      expect(error.code).toBe('no_face');
      expect(error.retryable).toBe(false);
    }
  });

  it('reads the scenario name, and falls back to ok', () => {
    expect(parseSelfieScenario('flaky')).toBe('flaky');
    expect(parseSelfieScenario(' NO_FACE ')).toBe('no_face');
    expect(parseSelfieScenario('slow')).toBe('slow');
    expect(parseSelfieScenario(undefined)).toBe('ok');
    expect(parseSelfieScenario('magic')).toBe('ok');
  });
});

describe('delays', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function settlesAt(run: () => Promise<unknown>, ms: number) {
    let done = false;
    const promise = run().then(() => (done = true));
    await jest.advanceTimersByTimeAsync(ms - 1);
    expect(done).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await promise;
    expect(done).toBe(true);
  }

  it('takes about 1.4 s to generate by default, and a moment for the shutter', async () => {
    expect(MOCK_GENERATE_DELAY_MS).toBe(1400);
    const service = createMockSelfie();
    await settlesAt(() => service.capturePhoto({ source: 'camera' }), MOCK_CAPTURE_DELAY_MS);
    await settlesAt(() => service.generateFutureYou({ photos: TWO, goalIds: ['run'], attempt: 1 }), 1400);
  });

  it('takes the delays it is given', async () => {
    const service = createMockSelfie({ captureDelayMs: 10, generateDelayMs: 200 });
    await settlesAt(() => service.capturePhoto({ source: 'library' }), 10);
    await settlesAt(() => service.generateFutureYou({ photos: TWO, goalIds: ['run'], attempt: 1 }), 200);
  });

  it('slow: generation takes four times as long', async () => {
    const service = createMockSelfie({ scenario: 'slow', generateDelayMs: 200 });
    await settlesAt(() => service.generateFutureYou({ photos: TWO, goalIds: ['run'], attempt: 1 }), 800);
  });

  it('sets no timer when the delays are 0', async () => {
    const service = instant();
    await service.capturePhoto({ source: 'camera' });
    await service.generateFutureYou({ photos: TWO, goalIds: ['run'], attempt: 1 });
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('SelfieError', () => {
  it('has a calm message for every code, and says which can be retried', () => {
    const retryable = { no_face: false, too_few_photos: false, moderation: false, rate_limited: true, network: true, unknown: true } as const;
    for (const code of Object.keys(SELFIE_MESSAGES) as (keyof typeof SELFIE_MESSAGES)[]) {
      const error = new SelfieError(code);
      expect(error).toBeInstanceOf(SelfieError);
      expect(error.retryable).toBe(retryable[code]);
      expect(error.message).toBe(SELFIE_MESSAGES[code]);
      expect(error.message).not.toMatch(/fail|wrong|error|invalid|!/i);
    }
  });

  it('turns any failure into one', () => {
    const ours = new SelfieError('moderation');
    expect(toSelfieError(ours)).toBe(ours);
    expect(toSelfieError(new Error('socket hang up'))).toMatchObject({ code: 'unknown', retryable: true, message: SELFIE_MESSAGES.unknown });
    expect(toSelfieError({ name: 'SelfieError', code: 'no_face' })).toMatchObject({ code: 'no_face', retryable: false });
    expect(toSelfieError({ name: 'SelfieError', code: 'made_up' }).code).toBe('unknown');
    expect(toSelfieError(undefined).code).toBe('unknown');
  });
});
