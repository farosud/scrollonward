/**
 * The selfie and future-you flow, once, for both places that have it: the
 * optional onboarding step and Profile. Photos, consent, generation, failure
 * and retry, deletion. Everything goes through the registry's `selfie` service.
 *
 * The flow can be left at any moment (it is optional, and "Skip for now" always
 * works). Work that is still in flight when that happens is dropped when it
 * comes back: it sets no state and changes nothing in the app.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { track } from '@/src/services/analytics/track';
import { getServices } from '@/src/services/registry';
import { futureYouArt } from '@/src/services/selfie/art';
import {
  MAX_SELFIE_PHOTOS,
  MIN_SELFIE_PHOTOS,
  toSelfieError,
  type FutureYouResult,
  type SelfieError,
  type SelfiePhoto,
  type SelfieSource,
} from '@/src/services/selfie/types';
import { useApp } from '@/src/state/AppContext';

/** idle: adding photos. failed: generation did not work. ready: the pictures exist. */
export type FutureYouStatus = 'idle' | 'adding' | 'generating' | 'failed' | 'ready';

export type FutureYou = {
  status: FutureYouStatus;
  /** The pictures exist (even while new ones are being made or just failed). */
  ready: boolean;
  /** The source of the photo being added right now, for the shutter flash. */
  adding: SelfieSource | null;
  photoCount: number;
  consent: boolean;
  /** Enough photos, consent given, nothing running, and nothing that the same photos would fail on again. */
  canGenerate: boolean;
  /** What is still missing, in a few words. */
  hint?: string;
  error: SelfieError | null;
  results: FutureYouResult[];
  addPhoto: (source: SelfieSource) => Promise<void>;
  toggleConsent: () => void;
  /** Makes the pictures. Also "Try again" (the attempt number goes up) and "Make new ones". */
  generate: () => Promise<void>;
  /** After a failure new photos could fix: clears the photos and starts over. */
  choosePhotosAgain: () => void;
  /** "Delete my photos and future you". */
  remove: () => void;
  /** "Skip for now": counted when there are no pictures yet, and leaves. */
  skip: () => void;
  /** The screen moved on: drop whatever is still running. */
  leave: () => void;
};

/** The library picker of the demo hands back a few photos at once: enough to reach this many. */
const LIBRARY_FILL = 3;

export function useFutureYou(where: 'onboarding' | 'profile'): FutureYou {
  const app = useApp();
  const [work, setWork] = useState<'idle' | 'generating' | SelfieSource>('idle');
  const [error, setError] = useState<SelfieError | null>(null);
  const [fresh, setFresh] = useState<FutureYouResult[] | null>(null);

  const appRef = useRef(app);
  useEffect(() => {
    appRef.current = app;
  });
  const busy = useRef(false);
  /** The photos of this session. The app stores only how many there are. */
  const photos = useRef<SelfiePhoto[]>([]);
  const attempt = useRef(0);
  const started = useRef(false);
  /** Goes up every time the flow is left: work started before that is dropped when it returns. */
  const visit = useRef(0);
  useEffect(
    () => () => {
      visit.current += 1;
    },
    [],
  );

  const leave = useCallback(() => {
    visit.current += 1;
    busy.current = false;
    attempt.current = 0;
    setWork('idle');
    setError(null);
  }, []);

  const addPhoto = useCallback(async (source: SelfieSource) => {
    if (busy.current) return;
    const have = appRef.current.selfieShots;
    if (have >= MAX_SELFIE_PHOTOS) {
      appRef.current.showToast(`${MAX_SELFIE_PHOTOS} photos is all we need.`);
      return;
    }
    const mine = visit.current;
    if (!started.current && have === 0) {
      started.current = true;
      track('selfie_started');
    }
    busy.current = true;
    setWork(source);
    setError(null);
    const want = source === 'library' ? Math.max(1, LIBRARY_FILL - have) : 1;
    try {
      for (let i = 0; i < want; i++) {
        const { photo } = await getServices().selfie.capturePhoto({ source });
        if (mine !== visit.current) return;
        photos.current = [...photos.current, photo].slice(-MAX_SELFIE_PHOTOS);
        appRef.current.setSelfieShots((n) => Math.min(MAX_SELFIE_PHOTOS, n + 1));
        track('selfie_photo_added', { source });
      }
    } catch {
      if (mine !== visit.current) return;
      appRef.current.showToast('That photo did not come through. Try once more.');
    }
    if (mine !== visit.current) return;
    busy.current = false;
    setWork('idle');
  }, []);

  const generate = useCallback(async () => {
    if (busy.current) return;
    const a = appRef.current;
    const mine = visit.current;
    attempt.current += 1;
    const n = attempt.current;
    busy.current = true;
    setWork('generating');
    setError(null);
    const startedAt = Date.now();
    try {
      const { results } = await getServices().selfie.generateFutureYou({ photos: photosFor(photos.current, a.selfieShots), goalIds: a.goalIds, attempt: n });
      // Left while it was running: the pictures are not kept and nothing changes.
      if (mine !== visit.current) return;
      attempt.current = 0;
      setFresh(results);
      appRef.current.setFutureYou(results.map((r) => r.goalId));
      track('selfie_generated', { goal_count: results.length, attempt: n, duration_ms: Math.max(0, Date.now() - startedAt) });
    } catch (e) {
      if (mine !== visit.current) return;
      const failure = toSelfieError(e);
      setError(failure);
      track('selfie_failed', { code: failure.code, attempt: n });
    }
    busy.current = false;
    setWork('idle');
  }, []);

  const forgetPhotos = useCallback(() => {
    for (const photo of photos.current) {
      try {
        void getServices().selfie.removePhoto(photo.id).catch(() => undefined);
      } catch {
        // Nothing to remove.
      }
    }
    photos.current = [];
  }, []);

  const choosePhotosAgain = useCallback(() => {
    forgetPhotos();
    attempt.current = 0;
    appRef.current.setSelfieShots(0);
    setError(null);
  }, [forgetPhotos]);

  const remove = useCallback(() => {
    visit.current += 1;
    busy.current = false;
    attempt.current = 0;
    started.current = false;
    forgetPhotos();
    void getServices().selfie.deleteAll?.().catch(() => undefined);
    setFresh(null);
    setError(null);
    setWork('idle');
    appRef.current.clearFutureYou();
    track('selfie_deleted');
  }, [forgetPhotos]);

  const skip = useCallback(() => {
    if (!appRef.current.futureYouReady) track('selfie_skipped', { where });
    leave();
  }, [leave, where]);

  const toggleConsent = useCallback(() => appRef.current.setSelfieConsent(!appRef.current.selfieConsent), []);

  const ready = app.futureYouReady;
  const status: FutureYouStatus = work === 'generating' ? 'generating' : work !== 'idle' ? 'adding' : error ? 'failed' : ready ? 'ready' : 'idle';
  const stuck = !!error && !error.retryable;
  const hint = stuck
    ? 'Choose other photos to try again'
    : app.selfieShots < MIN_SELFIE_PHOTOS
      ? `Add at least ${MIN_SELFIE_PHOTOS} photos`
      : !app.selfieConsent
        ? 'Tick the box to agree'
        : undefined;
  const results = ready
    ? app.futureYouGoals.map((goalId) => fresh?.find((r) => r.goalId === goalId) ?? { goalId, image: futureYouArt(goalId) })
    : [];

  return {
    status,
    ready,
    adding: work === 'camera' || work === 'library' ? work : null,
    photoCount: app.selfieShots,
    consent: app.selfieConsent,
    canGenerate: work === 'idle' && !hint,
    hint,
    error,
    results,
    addPhoto,
    toggleConsent,
    generate,
    choosePhotosAgain,
    remove,
    skip,
    leave,
  };
}

/**
 * The photos to make pictures from. After a restart the session has none: the
 * app keeps a count, not the photos, so the ones it still counts are named
 * here. (A real adapter keeps them in the user's private bucket and would list
 * them from there.)
 */
function photosFor(session: SelfiePhoto[], count: number): SelfiePhoto[] {
  const out = session.slice(0, count);
  for (let i = out.length; i < count; i++) out.push({ id: `kept-${i + 1}`, source: 'library', takenAt: new Date(0).toISOString() });
  return out;
}
