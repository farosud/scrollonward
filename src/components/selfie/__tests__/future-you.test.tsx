/**
 * The selfie and future-you flow on the real screens, over the mock selfie
 * service with its real delays: the optional onboarding step (idle, adding a
 * photo, generating, failed, ready, and skipping at any moment) and the
 * "Future you" section of Profile (create, make new ones, delete).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { act } from 'react';

import ProfileScreen from '@/app/(tabs)/profile';
import Index from '@/app/index';
import { getGoal } from '@/src/data/goals';
import { createMemoryAnalytics, type MemoryAnalytics } from '@/src/services/analytics/adapters';
import { resetFirstTimes } from '@/src/services/analytics/track';
import { createMockPurchases } from '@/src/services/purchases/mock';
import { resetServices, setServices } from '@/src/services/registry';
import { createMockSelfie, type SelfieScenario } from '@/src/services/selfie/mock';
import { SELFIE_MESSAGES, type SelfieService } from '@/src/services/selfie/types';
import { defaults, type Persisted } from '@/src/state/schema';
import { saveState } from '@/src/state/storage';
import { fakeRouter } from '@/src/testing/router';
import { createHarness, storedState, type Harness } from '@/src/testing/screens';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('expo-router', () => jest.requireActual('@/src/testing/router').routerMock());
jest.mock('react-native-reanimated', () => jest.requireActual('@/src/testing/reanimated').reanimatedMock());
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args) }));

const NOW = Date.UTC(2026, 11, 13, 15, 0);
const GENERATING = 'Creating your future you...';
const CONSENT = 'I agree to how my photos are used';
const TANGO = `Future you: ${getGoal('tango').title}`;
const RUN = `Future you: ${getGoal('run').title}`;

let h: Harness;
let analytics: MemoryAnalytics;
let fetchSpy: jest.SpyInstance;
/** What the selfie service was asked, in order. */
let asked: { call: string; attempt?: number; photos?: number; goalIds?: string[]; id?: string }[];

/** The mock selfie service with its real delays (0.18 s a photo, 1.4 s to generate), and a note of every call. */
function serve(scenario: SelfieScenario = 'ok') {
  const real = createMockSelfie({ scenario });
  const selfie: SelfieService = {
    capturePhoto(req) {
      asked.push({ call: 'capturePhoto' });
      return real.capturePhoto(req);
    },
    removePhoto(id) {
      asked.push({ call: 'removePhoto', id });
      return real.removePhoto(id);
    },
    generateFutureYou(req) {
      asked.push({ call: 'generateFutureYou', attempt: req.attempt, photos: req.photos.length, goalIds: req.goalIds });
      return real.generateFutureYou(req);
    },
  };
  setServices({ analytics, selfie, purchases: createMockPurchases({ delayMs: 0 }) });
}

const atSelfie = (over: Partial<Persisted> = {}): Persisted => ({ ...defaults, phase: 'onboarding', onboardingStep: 'selfie', city: 'Mendoza', goalIds: ['tango', 'run'], ...over });
const inApp = (over: Partial<Persisted> = {}): Persisted => atSelfie({ phase: 'app', ...over });
/** Photos added, the box ticked, pictures not made yet. */
const photosReady = { selfieShots: 2, selfieConsent: true };
const pictures = () => h.labels().filter((l) => l.startsWith('Future you: '));
const generations = () => asked.filter((a) => a.call === 'generateFutureYou');
const captured = (prefix: string) => analytics.events().filter((e) => e.startsWith(prefix));

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  fakeRouter.reset();
  resetFirstTimes();
  analytics = createMemoryAnalytics();
  asked = [];
  serve();
  fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new Error('no network in tests');
  });
  h = createHarness();
});

afterEach(async () => {
  await h.unmount();
  resetServices();
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
  jest.useRealTimers();
});

describe('the onboarding selfie step', () => {
  it('starts idle: a simulated camera, nothing to generate yet, and a way to skip', async () => {
    await saveState(atSelfie());
    await h.render(<Index />);

    const screen = h.screen();
    expect(screen).toContain('Simulated camera · 0 of 2 to 4 photos');
    expect(screen).toContain('Add at least 2 photos');
    expect(h.enabled('Create my future me')).toBe(false);
    expect(h.enabled('Skip for now')).toBe(true);
    expect(pictures()).toEqual([]);

    // The button does nothing until there is something to make pictures from.
    await h.press('Create my future me');
    expect(generations()).toEqual([]);
  });

  it('adds photos one at a time from the camera, then asks for consent', async () => {
    await saveState(atSelfie());
    await h.render(<Index />);

    await h.press('Take a selfie', 20);
    // While the shutter is busy nothing else can be started.
    expect(h.enabled('Take a selfie')).toBe(false);
    expect(h.enabled('Upload photos')).toBe(false);
    await h.tick(200);
    expect(h.screen()).toContain('Simulated camera · 1 of 2 to 4 photos');
    expect(h.screen()).toContain('Add at least 2 photos');

    await h.press('Take a selfie', 250);
    expect(h.screen()).toContain('Simulated camera · 2 of 2 to 4 photos');
    expect(h.screen()).toContain('Tick the box to agree');
    expect(h.enabled('Create my future me')).toBe(false);

    await h.press(CONSENT);
    expect(h.screen()).not.toContain('Tick the box to agree');
    expect(h.enabled('Create my future me')).toBe(true);

    expect(captured('selfie_')).toEqual(['selfie_started', 'selfie_photo_added', 'selfie_photo_added']);
    expect(analytics.propsOf('selfie_photo_added')).toEqual([{ source: 'camera' }, { source: 'camera' }]);
    await h.tick(300);
    expect(await storedState()).toMatchObject({ selfieShots: 2, selfieConsent: true, futureYouReady: false });
  });

  it('takes a few photos at once from the library, and four at most', async () => {
    await saveState(atSelfie());
    await h.render(<Index />);
    await h.press('Upload photos', 700);
    expect(h.screen()).toContain('Simulated camera · 3 of 2 to 4 photos');
    expect(analytics.propsOf('selfie_photo_added')).toEqual([{ source: 'library' }, { source: 'library' }, { source: 'library' }]);

    await h.press('Take a selfie', 250);
    expect(h.screen()).toContain('Simulated camera · 4 of 2 to 4 photos');
    await h.press('Take a selfie', 250);
    expect(h.screen()).toContain('Simulated camera · 4 of 2 to 4 photos');
    expect(h.screen()).toContain('4 photos is all we need.');
    expect(asked.filter((a) => a.call === 'capturePhoto')).toHaveLength(4);
  });

  it('generates: a calm wait, then the pictures for the board’s goals, stored as goal ids', async () => {
    await saveState(atSelfie(photosReady));
    await h.render(<Index />);
    await h.press('Create my future me');

    // Generating: the button says so and cannot be pressed twice, the camera says it takes a moment.
    expect(h.labels('progressbar')).toContain(GENERATING);
    expect(h.screen()).toContain('This takes a moment. You can skip and come back.');
    expect(h.enabled(GENERATING)).toBe(false);
    expect(h.enabled('Skip for now')).toBe(true);
    await h.press(GENERATING);
    expect(generations()).toHaveLength(1);

    await h.tick(1400);
    expect(pictures()).toEqual([TANGO, RUN]);
    expect(h.screen()).toContain('YOU IN 2027');
    expect(h.screen()).not.toContain('Simulated camera');
    // Ready: the one primary action is to carry on.
    expect(h.enabled('Continue')).toBe(true);
    expect(h.find('Create my future me')).toBeNull();

    expect(generations()).toEqual([{ call: 'generateFutureYou', attempt: 1, photos: 2, goalIds: ['tango', 'run'] }]);
    expect(analytics.propsOf('selfie_generated')).toEqual([{ goal_count: 2, attempt: 1, duration_ms: 1400 }]);

    await h.tick(300);
    const stored = await storedState();
    expect(stored).toMatchObject({ futureYouReady: true, futureYouGoals: ['tango', 'run'], selfieShots: 2, selfieConsent: true });
    // No picture, no asset number and no photo is in the stored state: only the count and the goal ids.
    expect(Object.keys(stored).filter((k) => /selfie|futureYou/i.test(k)).sort()).toEqual(['futureYouGoals', 'futureYouOn', 'futureYouReady', 'selfieConsent', 'selfieShots']);

    await h.press('Continue');
    expect(analytics.propsOf('onboarding_step_completed')).toEqual([{ step: 'selfie' }]);
    expect(analytics.events()).not.toContain('selfie_skipped');
    await h.tick(300);
    expect((await storedState()).onboardingStep).toBe('prefs');
  });

  it('a failure that can be retried says so kindly, and "Try again" asks with the next attempt', async () => {
    serve('flaky');
    await saveState(atSelfie(photosReady));
    await h.render(<Index />);
    await h.press('Create my future me', 1450);

    expect(h.screen()).toContain(SELFIE_MESSAGES.network);
    expect(h.screen()).toContain('Your photos are still here.');
    expect(h.screen()).toContain('Simulated camera · 2 of 2 to 4 photos');
    expect(h.find('Choose other photos')).toBeNull();
    expect(h.enabled('Try again')).toBe(true);
    expect(h.enabled('Skip for now')).toBe(true);
    expect(pictures()).toEqual([]);
    expect(analytics.propsOf('selfie_failed')).toEqual([{ code: 'network', attempt: 1 }]);
    expect((await storedState()).futureYouReady).toBe(false);

    await h.press('Try again', 1450);
    expect(pictures()).toEqual([TANGO, RUN]);
    expect(h.screen()).not.toContain(SELFIE_MESSAGES.network);
    expect(generations().map((g) => g.attempt)).toEqual([1, 2]);
    expect(analytics.propsOf('selfie_generated')).toEqual([{ goal_count: 2, attempt: 2, duration_ms: 1400 }]);
  });

  it('a failure the same photos would hit again asks for other photos instead of a retry', async () => {
    serve('no_face');
    await saveState(atSelfie(photosReady));
    await h.render(<Index />);
    await h.press('Create my future me', 1450);

    expect(h.screen()).toContain(SELFIE_MESSAGES.no_face);
    expect(h.screen()).toContain('Choose other photos to try again');
    expect(h.find('Try again')).toBeNull();
    expect(h.enabled('Create my future me')).toBe(false);
    expect(h.enabled('Skip for now')).toBe(true);
    expect(analytics.propsOf('selfie_failed')).toEqual([{ code: 'no_face', attempt: 1 }]);

    await h.press('Choose other photos');
    expect(h.screen()).not.toContain(SELFIE_MESSAGES.no_face);
    expect(h.screen()).toContain('Simulated camera · 0 of 2 to 4 photos');
    expect(h.screen()).toContain('Add at least 2 photos');
  });

  it('can be skipped while idle', async () => {
    await saveState(atSelfie());
    await h.render(<Index />);
    await h.press('Skip for now');

    expect(analytics.propsOf('selfie_skipped')).toEqual([{ where: 'onboarding' }]);
    expect(analytics.propsOf('onboarding_step_skipped')).toEqual([{ step: 'selfie' }]);
    expect(analytics.events()).not.toContain('onboarding_step_completed');
    await h.tick(300);
    expect(await storedState()).toMatchObject({ onboardingStep: 'prefs', futureYouReady: false, futureYouGoals: [] });
  });

  it('can be skipped after a failure', async () => {
    serve('flaky');
    await saveState(atSelfie(photosReady));
    await h.render(<Index />);
    await h.press('Create my future me', 1450);
    expect(h.screen()).toContain(SELFIE_MESSAGES.network);

    await h.press('Skip for now');
    expect(h.screen()).not.toContain(SELFIE_MESSAGES.network);
    expect(analytics.propsOf('selfie_skipped')).toEqual([{ where: 'onboarding' }]);
    await h.tick(300);
    expect(await storedState()).toMatchObject({ onboardingStep: 'prefs', futureYouReady: false });

    // Coming back to the step: the old failure is not waiting there.
    await h.press('Back');
    expect(h.screen()).toContain('Simulated camera · 2 of 2 to 4 photos');
    expect(h.screen()).not.toContain(SELFIE_MESSAGES.network);
    expect(h.enabled('Create my future me')).toBe(true);
  });

  it('skipped while generating: what comes back later changes nothing', async () => {
    await saveState(atSelfie(photosReady));
    await h.render(<Index />);
    await h.press('Create my future me', 400);
    expect(h.labels('progressbar')).toContain(GENERATING);

    await h.press('Skip for now');
    await h.tick(300);
    expect((await storedState()).onboardingStep).toBe('prefs');

    // The generation finishes a second later, with nobody waiting for it.
    await h.tick(2000);
    expect(generations()).toHaveLength(1);
    const stored = await storedState();
    expect(stored).toMatchObject({ onboardingStep: 'prefs', futureYouReady: false, futureYouGoals: [] });
    expect(analytics.events()).not.toContain('selfie_generated');
    expect(analytics.events()).not.toContain('selfie_failed');
    expect(pictures()).toEqual([]);

    // Back on the step it is idle again, and the button works.
    await h.press('Back');
    expect(h.labels('progressbar')).not.toContain(GENERATING);
    expect(h.enabled('Create my future me')).toBe(true);
    await h.press('Create my future me', 1450);
    expect(pictures()).toEqual([TANGO, RUN]);
    expect(generations().map((g) => g.attempt)).toEqual([1, 1]);
  });

  it('left with "Back" while generating: the same, nothing is kept', async () => {
    await saveState(atSelfie(photosReady));
    await h.render(<Index />);
    await h.press('Create my future me', 400);
    await h.press('Back');
    await h.tick(2000);
    expect(await storedState()).toMatchObject({ onboardingStep: 'breakdown', futureYouReady: false, futureYouGoals: [] });
    expect(analytics.events()).not.toContain('selfie_generated');
    // Going back is not skipping.
    expect(analytics.events()).not.toContain('selfie_skipped');
  });

  it('a failure while nobody is waiting is dropped too', async () => {
    serve('flaky');
    await saveState(atSelfie(photosReady));
    await h.render(<Index />);
    await h.press('Create my future me', 400);
    await h.press('Skip for now');
    await h.tick(2000);
    expect(analytics.events()).not.toContain('selfie_failed');
    expect(h.screen()).not.toContain(SELFIE_MESSAGES.network);
  });

  it('shows the pictures again when the step is opened after they were made', async () => {
    await saveState(atSelfie({ ...photosReady, futureYouReady: true, futureYouGoals: ['run'] }));
    await h.render(<Index />);
    expect(pictures()).toEqual([RUN]);
    expect(h.enabled('Continue')).toBe(true);
    // Skipping a step that is already done is not counted as skipping the selfie.
    await h.press('Skip for now');
    expect(analytics.events()).not.toContain('selfie_skipped');
  });
});

describe('Future you in Profile', () => {
  const section = () => h.root.container.queryAll((i) => i.props.testID === 'future-you')[0];

  it('invites, and makes the pictures through the same flow', async () => {
    await saveState(inApp());
    await h.render(<ProfileScreen />);
    expect(section()).toBeTruthy();
    expect(h.labels('button')).toContain('Add your selfie');
    expect(h.screen()).toContain('Optional. See yourself inside your goals. Photos stay private and you can delete them any time.');
    expect(h.screen()).not.toContain('Simulated camera');

    await h.press('Add your selfie');
    expect(h.screen()).toContain('Simulated camera · 0 of 2 to 4 photos');
    expect(h.enabled('Create my future me')).toBe(false);

    await h.press('Upload photos', 700);
    await h.press(CONSENT);
    expect(h.enabled('Create my future me')).toBe(true);
    await h.press('Create my future me', 400);
    expect(h.labels('progressbar')).toContain(GENERATING);
    await h.tick(1100);

    expect(pictures()).toEqual([TANGO, RUN]);
    expect(h.screen()).toContain('Show future me tiles');
    expect(h.screen()).toContain('Future you on board');
    expect(h.labels('button')).toEqual(expect.arrayContaining(['Make new future you pictures', 'Delete my photos and future you']));
    expect(h.labels('button')).not.toContain('Add your selfie');
    expect(captured('selfie_')).toEqual(['selfie_started', 'selfie_photo_added', 'selfie_photo_added', 'selfie_photo_added', 'selfie_generated']);

    await h.tick(300);
    expect(await storedState()).toMatchObject({ futureYouReady: true, futureYouGoals: ['tango', 'run'], selfieShots: 3, selfieConsent: true });
  });

  it('"Skip for now" closes the flow and leaves the invitation', async () => {
    await saveState(inApp());
    await h.render(<ProfileScreen />);
    await h.press('Add your selfie');
    await h.press('Skip for now');
    expect(h.screen()).not.toContain('Simulated camera');
    expect(h.labels('button')).toContain('Add your selfie');
    expect(analytics.propsOf('selfie_skipped')).toEqual([{ where: 'profile' }]);
  });

  it('shows stored pictures from their goal ids after a restart', async () => {
    await saveState(inApp({ ...photosReady, futureYouReady: true, futureYouGoals: ['paris', 'tango'] }));
    await h.render(<ProfileScreen />);
    expect(pictures()).toEqual([`Future you: ${getGoal('paris').title}`, TANGO]);
    expect(generations()).toEqual([]);
  });

  it('"Make new ones" makes pictures for the board as it is now', async () => {
    await saveState(inApp({ ...photosReady, futureYouReady: true, futureYouGoals: ['tango'] }));
    await h.render(<ProfileScreen />);
    expect(pictures()).toEqual([TANGO]);

    await h.press('Make new future you pictures', 400);
    expect(h.labels('progressbar')).toContain(GENERATING);
    // The pictures they have stay on screen while new ones are made.
    expect(pictures()).toEqual([TANGO]);
    await h.tick(1100);

    expect(pictures()).toEqual([TANGO, RUN]);
    // The photos of an earlier session are not on the device: the count stands in for them.
    expect(generations()).toEqual([{ call: 'generateFutureYou', attempt: 1, photos: 2, goalIds: ['tango', 'run'] }]);
    expect(analytics.propsOf('selfie_generated')).toEqual([{ goal_count: 2, attempt: 1, duration_ms: 1400 }]);
    await h.tick(300);
    expect((await storedState()).futureYouGoals).toEqual(['tango', 'run']);
  });

  it('keeps the pictures when making new ones does not work, and offers to try again', async () => {
    serve('flaky');
    await saveState(inApp({ ...photosReady, futureYouReady: true, futureYouGoals: ['tango'] }));
    await h.render(<ProfileScreen />);
    await h.press('Make new future you pictures', 1450);

    expect(h.screen()).toContain(`${SELFIE_MESSAGES.network} The pictures you have are still here.`);
    expect(pictures()).toEqual([TANGO]);
    expect((await storedState()).futureYouGoals).toEqual(['tango']);
    expect(h.labels('button')).toContain('Try making new pictures again');

    await h.press('Try making new pictures again', 1450);
    expect(pictures()).toEqual([TANGO, RUN]);
    expect(h.screen()).not.toContain('The pictures you have are still here.');
    expect(generations().map((g) => g.attempt)).toEqual([1, 2]);
  });

  it('the toggle hides the tiles without deleting anything', async () => {
    await saveState(inApp({ ...photosReady, futureYouReady: true, futureYouGoals: ['tango'] }));
    await h.render(<ProfileScreen />);
    // The board preview carries a future-you tile.
    expect(h.screen()).toContain('YOU IN 2027');

    const toggle = h.root.container.queryAll((i) => i.props.accessibilityLabel === 'Show future me tiles' && typeof i.props.onChange === 'function')[0];
    expect(toggle.props.value).toBe(true);
    await act(async () => toggle.props.onChange({ nativeEvent: { value: false } }));
    await h.tick(300);

    expect(h.screen()).not.toContain('YOU IN 2027');
    // The pictures are still theirs, right there in the section.
    expect(pictures()).toEqual([TANGO]);
    expect(await storedState()).toMatchObject({ futureYouOn: false, futureYouReady: true, futureYouGoals: ['tango'], selfieShots: 2 });
  });

  it('"Delete my photos and future you" removes the photos, the consent and the pictures', async () => {
    await saveState(inApp());
    await h.render(<ProfileScreen />);
    await h.press('Add your selfie');
    await h.press('Take a selfie', 250);
    await h.press('Take a selfie', 250);
    await h.press(CONSENT);
    await h.press('Create my future me', 1450);
    expect(pictures()).toEqual([TANGO, RUN]);

    await h.press('Delete my photos and future you');
    expect(h.screen()).toContain('Photos and future you deleted');
    expect(pictures()).toEqual([]);
    expect(h.labels()).not.toContain('Your selfie');
    expect(h.labels('button')).toContain('Add your selfie');
    expect(h.screen()).not.toContain('Future you on board');
    // Each photo of this session is removed from the service.
    expect(asked.filter((a) => a.call === 'removePhoto').map((a) => a.id)).toEqual(['selfie-1', 'selfie-2']);
    expect(analytics.propsOf('selfie_deleted')).toEqual([{}]);

    await h.tick(300);
    expect(await storedState()).toMatchObject({ selfieShots: 0, selfieConsent: false, futureYouReady: false, futureYouGoals: [], futureYouOn: true });

    // Starting over is a new start: photos and consent are asked for again.
    await h.press('Add your selfie');
    expect(h.screen()).toContain('Simulated camera · 0 of 2 to 4 photos');
    expect(h.enabled('Create my future me')).toBe(false);
  });

  it('deleting while new ones are being made keeps nothing of them', async () => {
    await saveState(inApp({ ...photosReady, futureYouReady: true, futureYouGoals: ['tango'] }));
    await h.render(<ProfileScreen />);
    await h.press('Make new future you pictures', 400);
    await h.press('Delete my photos and future you');
    await h.tick(2000);
    expect(pictures()).toEqual([]);
    expect(await storedState()).toMatchObject({ futureYouReady: false, futureYouGoals: [], selfieShots: 0 });
    expect(analytics.events()).not.toContain('selfie_generated');
  });
});
