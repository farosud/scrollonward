import type { FetchInit, FetchLike, FetchResponse } from '../common.ts';
import { base64Encode } from '../bytes.ts';
import type { HandlerDeps, PhotoStorage } from '../handler.ts';
import { createMemoryLimiter } from '../ratelimit.ts';

export const USER = '11111111-1111-4111-8111-111111111111';
export const OTHER = '22222222-2222-4222-8222-222222222222';
export const NOW = Date.parse('2026-12-13T12:00:00.000Z');

export const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]);
export const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
export const PNG_B64 = base64Encode(PNG);

export function reply(status: number, json: unknown = {}, bytes?: Uint8Array): FetchResponse {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => json,
    arrayBuffer: async () => (bytes ?? new Uint8Array()).slice().buffer,
  };
}

export type Call = { url: string; init?: FetchInit };

/** A fetch that answers from a queue (or a function) and remembers what it was asked. */
export function fakeFetch(answers: (FetchResponse | ((call: Call) => FetchResponse))[] | ((call: Call) => FetchResponse)) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call = { url, init };
    calls.push(call);
    const next = typeof answers === 'function' ? answers : answers[Math.min(calls.length - 1, answers.length - 1)];
    return typeof next === 'function' ? next(call) : next;
  };
  return { fetch, calls };
}

export function memoryStorage(files: Record<string, Uint8Array> = {}) {
  const store = new Map(Object.entries(files));
  const uploads: string[] = [];
  const storage: PhotoStorage = {
    download: async (path) => store.get(path) ?? null,
    upload: async (path, bytes) => {
      uploads.push(path);
      store.set(path, bytes);
    },
    signUrl: async (path) => `https://signed.example/${path}?token=t`,
  };
  return { storage, store, uploads };
}

export const photoPaths = (user = USER) => [`${user}/photos/a.jpg`, `${user}/photos/b.jpg`];

export function deps(over: Partial<HandlerDeps> = {}): HandlerDeps {
  return {
    env: () => ({ IMAGE_PROVIDER: 'openai', IMAGE_API_KEY: 'key-123' }),
    getUser: async (token) => (token === 'good' ? USER : null),
    hit: async () => 0,
    memory: createMemoryLimiter(),
    storage: memoryStorage({ [photoPaths()[0]]: JPEG, [photoPaths()[1]]: JPEG }).storage,
    fetch: fakeFetch([reply(200, { data: [{ b64_json: PNG_B64 }] })]).fetch,
    sleep: async () => undefined,
    now: () => NOW,
    ...over,
  };
}

export function request(body: unknown, headers: Record<string, string> = { authorization: 'Bearer good' }, method = 'POST') {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { method, headers: { get: (name: string) => lower[name.toLowerCase()] ?? null }, text: async () => text };
}

export const goodBody = () => ({ photos: photoPaths(), goals: [{ id: 'tango', title: 'Dance tango' }], attempt: 1 });
