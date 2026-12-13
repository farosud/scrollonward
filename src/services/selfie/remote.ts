/**
 * The selfie service backed by the `selfie` Edge Function and the private
 * `selfies` bucket. See the header of `types.ts` for what it does.
 *
 * Whenever it cannot do the real thing it hands the call to the mock service
 * (`fallback`) instead of failing: no session, no picker, photos that are not
 * uploaded ones, or a function that is off (not deployed, no provider key).
 * Real failures of a real attempt are `SelfieError`s with calm words.
 */
import { ensureSession, type SessionApi } from '@/src/services/backend/auth';
import { sniffImage } from '@/supabase/functions/selfie/bytes';
import { BUCKET, LIMITS, validateRequest, validateResponse } from '@/supabase/functions/selfie/schema';
import { GOALS } from '@/src/data/goals';
import type { GoalId } from '@/src/types';

import { futureYouArt, futureYouPicks } from './art';
import type { PhotoPicker } from './picker';
import { MAX_SELFIE_PHOTOS, SelfieError, type FutureYouResult, type SelfiePhoto, type SelfieService } from './types';

export const SELFIE_FUNCTION = 'selfie';

type StorageResult = Promise<{ error: unknown }>;

/** The part of a Supabase client this needs. A real `SupabaseClient` fits; tests pass a fake. */
export type SelfieClient = {
  auth: SessionApi;
  functions: {
    invoke(name: string, options?: { body?: Record<string, unknown>; signal?: AbortSignal }): Promise<{ data: unknown; error: unknown }>;
  };
  storage: {
    from(bucket: string): {
      upload(path: string, body: ArrayBuffer, options: { contentType: string; upsert?: boolean }): StorageResult;
      remove(paths: string[]): StorageResult;
      list(path: string, options?: { limit?: number }): Promise<{ data: { name: string }[] | null; error: unknown }>;
    };
  };
};

export type RemoteSelfieOptions = {
  client: () => SelfieClient | null;
  /** The mock: used whenever the real thing cannot run. */
  fallback: SelfieService;
  pick: PhotoPicker;
  now?: () => number;
  /** Milliseconds to wait for the pictures. */
  timeoutMs?: number;
  /** Told why the mock answered instead. Never given a path, a photo or a user id. */
  onFallback?: (reason: string) => void;
};

export const GENERATE_TIMEOUT_MS = 120_000;

const REMOTE_PHOTO = /^[^/]+\/photos\/[^/]+$/;

/** True for the id of a photo this service uploaded (as opposed to a mock one). */
export function isRemotePhoto(id: string): boolean {
  return REMOTE_PHOTO.test(id);
}

type Failure = { status?: number; code?: string; offline: boolean };

/** What a failed `functions.invoke` was: supabase-js puts the Response on `error.context` for an HTTP error. */
export async function readFailure(error: unknown): Promise<Failure> {
  const e = (error && typeof error === 'object' ? error : {}) as { name?: string; context?: unknown };
  const response = e.context as { status?: number; json?: () => Promise<unknown> } | undefined;
  if (response && typeof response.status === 'number') {
    let code: string | undefined;
    try {
      const body = (await response.json?.()) as { error?: unknown } | undefined;
      if (typeof body?.error === 'string') code = body.error;
    } catch {
      code = undefined;
    }
    return { status: response.status, code, offline: false };
  }
  return { offline: true };
}

const goalTitle = (id: GoalId) => GOALS.find((g) => g.id === id)?.title ?? id;
const randomId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const EXTENSION = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;

export function createRemoteSelfie(options: RemoteSelfieOptions): SelfieService {
  const now = options.now ?? Date.now;
  const timeoutMs = options.timeoutMs ?? GENERATE_TIMEOUT_MS;
  const { fallback } = options;
  /** Photos a multi-select gave beyond the first, handed out by the next `capturePhoto` calls. */
  const queued: SelfiePhoto[] = [];

  const mock = (reason: string) => {
    options.onFallback?.(reason);
  };

  async function session(): Promise<{ client: SelfieClient; userId: string } | null> {
    const client = options.client();
    if (!client) return null;
    const result = await ensureSession(client.auth).catch(() => null);
    return result?.ok ? { client, userId: result.userId } : null;
  }

  return {
    async capturePhoto({ source }) {
      const queuedPhoto = queued.shift();
      if (queuedPhoto) return { photo: queuedPhoto };

      const live = await session();
      if (!live) {
        mock('no_session');
        return fallback.capturePhoto({ source });
      }
      const picked = await options.pick(source, MAX_SELFIE_PHOTOS);
      if (picked.kind === 'unavailable') {
        mock('no_picker');
        return fallback.capturePhoto({ source });
      }
      if (picked.kind !== 'picked') throw new SelfieError('unknown');

      const photos: SelfiePhoto[] = [];
      for (const image of picked.images) {
        const mime = sniffImage(new Uint8Array(image.bytes.slice(0, 16)));
        if (!mime || image.bytes.byteLength > LIMITS.photoBytes) throw new SelfieError('moderation');
        const id = `${live.userId}/photos/${randomId()}.${EXTENSION[mime]}`;
        const { error } = await live.client.storage.from(BUCKET).upload(id, image.bytes, { contentType: mime, upsert: false });
        if (error) throw new SelfieError('network');
        photos.push({ id, source, takenAt: new Date(now()).toISOString() });
      }
      const [first, ...rest] = photos;
      queued.push(...rest);
      return { photo: first };
    },

    async removePhoto(id) {
      if (!isRemotePhoto(id)) return fallback.removePhoto(id);
      const client = options.client();
      if (!client) return;
      await client.storage.from(BUCKET).remove([id]);
    },

    async deleteAll() {
      const live = await session();
      if (!live) return;
      const bucket = live.client.storage.from(BUCKET);
      for (const folder of ['photos', 'results']) {
        const { data } = await bucket.list(`${live.userId}/${folder}`, { limit: 100 });
        const names = (data ?? []).map((f) => `${live.userId}/${folder}/${f.name}`);
        if (names.length) await bucket.remove(names);
      }
      queued.length = 0;
    },

    async generateFutureYou(req) {
      if (req.photos.length > 0 && !req.photos.every((p) => isRemotePhoto(p.id))) {
        mock('mock_photos');
        return fallback.generateFutureYou(req);
      }
      const live = await session();
      if (!live) {
        mock('no_session');
        return fallback.generateFutureYou(req);
      }

      const picks = futureYouPicks(req.goalIds);
      const body = { photos: req.photos.map((p) => p.id), goals: picks.map((id) => ({ id, title: goalTitle(id) })), attempt: req.attempt };
      const checked = validateRequest(body, live.userId);
      if (!checked.ok) {
        // The same checks the function makes: too few photos, or a path that is not ours.
        throw new SelfieError(req.photos.length < LIMITS.minPhotos ? 'too_few_photos' : 'unknown');
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let data: unknown;
      let error: unknown;
      try {
        ({ data, error } = await live.client.functions.invoke(SELFIE_FUNCTION, { body, signal: controller.signal }));
      } catch (thrown) {
        error = thrown ?? new Error('invoke failed');
      } finally {
        clearTimeout(timer);
      }

      if (error) {
        const failure = await readFailure(error);
        if (failure.offline) throw new SelfieError('network');
        if (failure.status === 404 || failure.code === 'image_unavailable') {
          // Not deployed, or no provider key yet: the demo pictures, quietly.
          mock('function_off');
          return fallback.generateFutureYou(req);
        }
        if (failure.code === 'rate_limited') throw new SelfieError('rate_limited');
        if (failure.code === 'moderation' || failure.code === 'photos_unreadable') throw new SelfieError('moderation');
        if (failure.code === 'upstream_error') throw new SelfieError('network');
        throw new SelfieError('unknown');
      }

      const answer = validateResponse(data);
      if (!answer.ok) throw new SelfieError('unknown');
      const results: FutureYouResult[] = answer.value.results.map((r) => ({ goalId: r.goalId as GoalId, image: futureYouArt(r.goalId as GoalId), uri: r.url }));
      return { results, generatedAt: answer.value.generatedAt };
    },
  };
}
