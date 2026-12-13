import { USER } from '@/supabase/functions/selfie/__tests__/helpers';

import { futureYouArt } from '../art';
import { createMockSelfie } from '../mock';
import { createRemoteSelfie, isRemotePhoto, readFailure, type SelfieClient } from '../remote';
import type { PhotoPicker, PickResult } from '../picker';
import { createSelfieService, selfieRemoteEnabled } from '../select';
import { SelfieError, type SelfiePhoto, type SelfieService } from '../types';

const NOW = Date.parse('2026-12-13T12:00:00.000Z');
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]).buffer;
const TEXT = new TextEncoder().encode('<html>nope</html>').buffer as ArrayBuffer;

const photo = (n: number): SelfiePhoto => ({ id: `${USER}/photos/p${n}.jpg`, source: 'camera', takenAt: new Date(NOW).toISOString() });
const TWO = [photo(1), photo(2)];

type Invoke = (name: string, options?: { body?: Record<string, unknown>; signal?: AbortSignal }) => Promise<{ data: unknown; error: unknown }>;

function httpError(status: number, body?: unknown) {
  return { name: 'FunctionsHttpError', context: { status, json: async () => body } };
}

function fakeClient(over: { invoke?: Invoke; session?: boolean; uploadError?: unknown } = {}) {
  const uploads: { path: string; type: string }[] = [];
  const removed: string[][] = [];
  const invoke = jest.fn<ReturnType<Invoke>, Parameters<Invoke>>(
    over.invoke ??
      (async (_n, o) => {
        const goals = (o?.body?.goals as { id: string }[]) ?? [];
        return {
          data: { results: goals.map((g) => ({ goalId: g.id, path: `${USER}/results/${g.id}.png`, url: `https://signed.example/${g.id}.png` })), generatedAt: new Date(NOW).toISOString() },
          error: null,
        };
      }),
  );
  const session = { user: { id: USER } };
  const client: SelfieClient = {
    auth: {
      getSession: async () => ({ data: { session: over.session === false ? null : session }, error: null }),
      signInAnonymously: async () => ({ data: { session: over.session === false ? null : session }, error: over.session === false ? { message: 'nope', status: 422 } : null }),
    },
    functions: { invoke },
    storage: {
      from: () => ({
        upload: async (path, _b, o) => {
          uploads.push({ path, type: o.contentType });
          return { error: over.uploadError ?? null };
        },
        remove: async (paths) => {
          removed.push(paths);
          return { error: null };
        },
        list: async (path) => ({ data: path.endsWith('photos') ? [{ name: 'a.jpg' }] : [{ name: 'tango.png' }], error: null }),
      }),
    },
  };
  return { client, invoke, uploads, removed };
}

const mock = () => createMockSelfie({ captureDelayMs: 0, generateDelayMs: 0, now: () => NOW });
const pick = (result: PickResult): PhotoPicker => jest.fn(async () => result);
const picked = (n = 1): PickResult => ({ kind: 'picked', images: Array.from({ length: n }, () => ({ bytes: JPEG, mime: 'image/jpeg' })) });

function service(c: ReturnType<typeof fakeClient> | null, p: PhotoPicker = pick(picked()), fallback: SelfieService = mock(), onFallback?: (r: string) => void) {
  return createRemoteSelfie({ client: () => c?.client ?? null, fallback, pick: p, now: () => NOW, onFallback });
}

async function failure(promise: Promise<unknown>): Promise<SelfieError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SelfieError) return error;
    throw error;
  }
  throw new Error('Expected a SelfieError.');
}

describe('selection', () => {
  it('reads the flag', () => {
    expect(selfieRemoteEnabled('1')).toBe(true);
    expect(selfieRemoteEnabled(' TRUE ')).toBe(true);
    expect(selfieRemoteEnabled('0')).toBe(false);
    expect(selfieRemoteEnabled(undefined)).toBe(false);
  });

  it('is the mock with the flag off, without asking for a client', async () => {
    const client = jest.fn(() => null);
    const s = createSelfieService({ remote: false, scenario: 'ok', client });
    expect(client).not.toHaveBeenCalled();
    expect((await s.capturePhoto({ source: 'camera' })).photo.id).toMatch(/^selfie-/);
  });

  it('is the mock with the flag on but no Supabase client', async () => {
    const s = createSelfieService({ remote: true, scenario: 'ok', client: () => null });
    expect((await s.capturePhoto({ source: 'camera' })).photo.id).toMatch(/^selfie-/);
    expect(s.deleteAll).toBeUndefined();
  });

  it('is the remote service with the flag on and a client', () => {
    const s = createSelfieService({ remote: true, scenario: 'ok', client: () => fakeClient().client });
    expect(typeof s.deleteAll).toBe('function');
  });
});

describe('capturePhoto', () => {
  it('uploads to the user\'s own photos folder and returns the path as the id', async () => {
    const c = fakeClient();
    const { photo } = await service(c).capturePhoto({ source: 'camera' });
    expect(isRemotePhoto(photo.id)).toBe(true);
    expect(photo.id.startsWith(`${USER}/photos/`)).toBe(true);
    expect(photo.id.endsWith('.jpg')).toBe(true);
    expect(c.uploads).toEqual([{ path: photo.id, type: 'image/jpeg' }]);
  });

  it('hands out a multi-select one photo per call, asking the picker once', async () => {
    const c = fakeClient();
    const p = pick(picked(3));
    const s = service(c, p);
    const ids = [(await s.capturePhoto({ source: 'library' })).photo.id, (await s.capturePhoto({ source: 'library' })).photo.id, (await s.capturePhoto({ source: 'library' })).photo.id];
    expect(new Set(ids).size).toBe(3);
    expect(p).toHaveBeenCalledTimes(1);
    expect(c.uploads).toHaveLength(3);
  });

  it('uses the mock camera, quietly, with no session or no picker', async () => {
    const reasons: string[] = [];
    const noSession = await service(fakeClient({ session: false }), pick(picked()), mock(), (r) => reasons.push(r)).capturePhoto({ source: 'camera' });
    expect(noSession.photo.id).toMatch(/^selfie-/);
    const noPicker = await service(fakeClient(), pick({ kind: 'unavailable' }), mock(), (r) => reasons.push(r)).capturePhoto({ source: 'camera' });
    expect(noPicker.photo.id).toMatch(/^selfie-/);
    expect(reasons).toEqual(['no_session', 'no_picker']);
  });

  it('fails with a calm error when the person cancels or says no to the camera', async () => {
    expect((await failure(service(fakeClient(), pick({ kind: 'cancelled' })).capturePhoto({ source: 'camera' }))).code).toBe('unknown');
    expect((await failure(service(fakeClient(), pick({ kind: 'denied' })).capturePhoto({ source: 'camera' }))).code).toBe('unknown');
  });

  it('refuses a file that is not a JPEG, PNG or WebP, and does not upload it', async () => {
    const c = fakeClient();
    const bad = pick({ kind: 'picked', images: [{ bytes: TEXT, mime: 'image/jpeg' }] });
    expect((await failure(service(c, bad).capturePhoto({ source: 'library' }))).code).toBe('moderation');
    expect(c.uploads).toHaveLength(0);
  });

  it('says network when the upload fails', async () => {
    expect((await failure(service(fakeClient({ uploadError: { message: 'x' } })).capturePhoto({ source: 'camera' }))).code).toBe('network');
  });
});

describe('generateFutureYou', () => {
  it('sends the photo paths, goals and attempt, and maps the answer to pictures with links', async () => {
    const c = fakeClient();
    const out = await service(c).generateFutureYou({ photos: TWO, goalIds: ['tango', 'paris'], attempt: 2 });
    expect(c.invoke).toHaveBeenCalledTimes(1);
    const [name, options] = c.invoke.mock.calls[0];
    expect(name).toBe('selfie');
    expect(options?.body).toEqual({
      photos: TWO.map((p) => p.id),
      goals: [{ id: 'tango', title: 'Dance tango' }, { id: 'paris', title: 'Visit Paris' }],
      attempt: 2,
    });
    expect(out.results.map((r) => r.goalId)).toEqual(['tango', 'paris']);
    expect(out.results[0].uri).toBe('https://signed.example/tango.png');
    expect(out.results[0].image).toBe(futureYouArt('tango'));
  });

  it('uses the mock pictures when the photos are mock ones, without calling the function', async () => {
    const c = fakeClient();
    const mockPhotos: SelfiePhoto[] = [{ id: 'selfie-1', source: 'camera', takenAt: '' }, { id: 'kept-2', source: 'library', takenAt: '' }];
    const out = await service(c).generateFutureYou({ photos: mockPhotos, goalIds: ['tango'], attempt: 1 });
    expect(c.invoke).not.toHaveBeenCalled();
    expect(out.results[0].uri).toBeUndefined();
  });

  it('uses the mock pictures with no session', async () => {
    const c = fakeClient({ session: false });
    const out = await service(c).generateFutureYou({ photos: TWO, goalIds: ['tango'], attempt: 1 });
    expect(c.invoke).not.toHaveBeenCalled();
    expect(out.results).toHaveLength(1);
  });

  it.each([
    ['not deployed (404)', httpError(404)],
    ['no provider key (503 image_unavailable)', httpError(503, { error: 'image_unavailable' })],
  ])('uses the mock pictures, quietly, when the function is %s', async (_n, error) => {
    const reasons: string[] = [];
    const c = fakeClient({ invoke: async () => ({ data: null, error }) });
    const out = await service(c, pick(picked()), mock(), (r) => reasons.push(r)).generateFutureYou({ photos: TWO, goalIds: ['tango'], attempt: 1 });
    expect(out.results[0].uri).toBeUndefined();
    expect(reasons).toEqual(['function_off']);
  });

  it.each([
    ['rate_limited', httpError(429, { error: 'rate_limited' }), 'rate_limited'],
    ['moderation', httpError(422, { error: 'moderation' }), 'moderation'],
    ['unreadable photos', httpError(422, { error: 'photos_unreadable' }), 'moderation'],
    ['provider trouble', httpError(502, { error: 'upstream_error' }), 'network'],
    ['a bad request', httpError(400, { error: 'bad_request' }), 'unknown'],
    ['an unexplained 500', httpError(500), 'unknown'],
    ['no connection', { name: 'FunctionsFetchError', message: 'Failed to fetch' }, 'network'],
  ])('maps %s to a calm SelfieError (%s)', async (_n, error, code) => {
    const c = fakeClient({ invoke: async () => ({ data: null, error }) });
    expect((await failure(service(c).generateFutureYou({ photos: TWO, goalIds: ['tango'], attempt: 1 }))).code).toBe(code);
  });

  it('maps a thrown invoke (an aborted or dropped call) to network', async () => {
    const c = fakeClient({ invoke: async () => { throw new Error('aborted'); } });
    expect((await failure(service(c).generateFutureYou({ photos: TWO, goalIds: ['tango'], attempt: 1 }))).code).toBe('network');
  });

  it('refuses an answer that is not the function\'s shape', async () => {
    const c = fakeClient({ invoke: async () => ({ data: { results: [{ goalId: 'tango', path: 'x', url: 'http://insecure' }], generatedAt: 'now' }, error: null }) });
    expect((await failure(service(c).generateFutureYou({ photos: TWO, goalIds: ['tango'], attempt: 1 }))).code).toBe('unknown');
  });

  it('says too few photos without calling the function', async () => {
    const c = fakeClient();
    expect((await failure(service(c).generateFutureYou({ photos: [photo(1)], goalIds: ['tango'], attempt: 1 }))).code).toBe('too_few_photos');
    expect(c.invoke).not.toHaveBeenCalled();
  });

  it('gives up after the timeout and reports network', async () => {
    jest.useFakeTimers();
    try {
      const c = fakeClient({
        invoke: (_n, o) => new Promise((_resolve, reject) => o?.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
      });
      const s = createRemoteSelfie({ client: () => c.client, fallback: mock(), pick: pick(picked()), timeoutMs: 50 });
      const pending = failure(s.generateFutureYou({ photos: TWO, goalIds: ['tango'], attempt: 1 }));
      await jest.advanceTimersByTimeAsync(60);
      expect((await pending).code).toBe('network');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('removing', () => {
  it('removes an uploaded photo from the bucket and leaves a mock photo alone', async () => {
    const c = fakeClient();
    const s = service(c);
    await s.removePhoto(photo(1).id);
    await s.removePhoto('selfie-1');
    expect(c.removed).toEqual([[photo(1).id]]);
  });

  it('deleteAll removes the user\'s photos and results', async () => {
    const c = fakeClient();
    await service(c).deleteAll!();
    expect(c.removed).toEqual([[`${USER}/photos/a.jpg`], [`${USER}/results/tango.png`]]);
  });

  it('deleteAll does nothing without a session', async () => {
    const c = fakeClient({ session: false });
    await expect(service(c).deleteAll!()).resolves.toBeUndefined();
    expect(c.removed).toHaveLength(0);
  });
});

describe('readFailure', () => {
  it('reads the status and code from a Response on the error', async () => {
    expect(await readFailure(httpError(429, { error: 'rate_limited' }))).toEqual({ status: 429, code: 'rate_limited', offline: false });
  });
  it('survives a body that is not JSON, and treats an error with no response as offline', async () => {
    const bad = { context: { status: 500, json: async () => { throw new Error('x'); } } };
    expect(await readFailure(bad)).toEqual({ status: 500, code: undefined, offline: false });
    expect(await readFailure(new Error('x'))).toEqual({ offline: true });
    expect(await readFailure(null)).toEqual({ offline: true });
  });
});
