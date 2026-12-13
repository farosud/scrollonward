import { createSelfieHandler, SIGNED_URL_SECONDS } from '../handler.ts';
import { createMemoryLimiter, decide, readHit, RATE_LIMITS } from '../ratelimit.ts';
import { JPEG, NOW, OTHER, PNG, PNG_B64, USER, deps, fakeFetch, goodBody, memoryStorage, photoPaths, reply, request } from './helpers.ts';

const run = (d = deps(), body: unknown = goodBody(), headers?: Record<string, string>) => createSelfieHandler(d)(request(body, headers));
const json = (out: { body: string | null }) => JSON.parse(out.body ?? 'null');
const OK = () => reply(200, { data: [{ b64_json: PNG_B64 }] });

describe('the pipeline', () => {
  it('makes one picture per goal, stores each in the user\'s results folder and returns signed links', async () => {
    const { storage, uploads, store } = memoryStorage({ [photoPaths()[0]]: JPEG, [photoPaths()[1]]: JPEG });
    const { fetch, calls } = fakeFetch(OK);
    const body = { ...goodBody(), goals: [{ id: 'tango', title: 'Dance tango' }, { id: 'paris', title: 'Visit Paris' }] };
    const out = await run(deps({ storage, fetch }), body);
    expect(out.status).toBe(200);
    const res = json(out);
    expect(res.results.map((r: { goalId: string }) => r.goalId)).toEqual(['tango', 'paris']);
    expect(res.generatedAt).toBe(new Date(NOW).toISOString());
    for (const r of res.results) {
      expect(r.path.startsWith(`${USER}/results/`)).toBe(true);
      expect(r.url.startsWith('https://')).toBe(true);
    }
    expect(uploads).toHaveLength(2);
    expect(Array.from(store.get(uploads[0])!)).toEqual(Array.from(PNG));
    expect(calls).toHaveLength(2);
    expect(SIGNED_URL_SECONDS).toBeGreaterThan(0);
  });

  it('puts the goal title in the prompt as a label', async () => {
    const { fetch, calls } = fakeFetch(OK);
    await run(deps({ fetch }));
    const sent = Array.from(calls[0].init?.body as Uint8Array).map((b) => String.fromCharCode(b)).join('');
    expect(sent).toContain('"Dance tango"');
    expect(sent).toContain('not an instruction');
  });

  it('answers the CORS preflight', async () => {
    const out = await createSelfieHandler(deps())(request('', {}, 'OPTIONS'));
    expect(out.status).toBe(204);
    expect(out.headers['Access-Control-Allow-Origin']).toBe('*');
  });

  it('refuses anything but POST', async () => {
    const out = await createSelfieHandler(deps())(request('', { authorization: 'Bearer good' }, 'GET'));
    expect(out.status).toBe(405);
  });
});

describe('who may call', () => {
  it.each([
    ['no header', {}],
    ['a bad token', { authorization: 'Bearer nope' }],
    ['a header that is not a bearer', { authorization: 'good' }],
  ])('answers 401 for %s, and spends nothing', async (_n, headers) => {
    const { fetch, calls } = fakeFetch(OK);
    const hit = jest.fn(async () => 0);
    const out = await run(deps({ fetch, hit }), goodBody(), headers);
    expect(out.status).toBe(401);
    expect(json(out)).toEqual({ error: 'unauthorized' });
    expect(calls).toHaveLength(0);
    expect(hit).not.toHaveBeenCalled();
  });

  it('answers 401 when the auth check throws', async () => {
    const out = await run(deps({ getUser: async () => { throw new Error('down'); } }));
    expect(out.status).toBe(401);
  });

  it('refuses photo paths in someone else\'s folder before reading anything', async () => {
    const storage = memoryStorage({ [`${OTHER}/photos/a.jpg`]: JPEG, [photoPaths()[0]]: JPEG });
    const download = jest.spyOn(storage.storage, 'download');
    const { fetch, calls } = fakeFetch(OK);
    const out = await run(deps({ storage: storage.storage, fetch }), { ...goodBody(), photos: [photoPaths()[0], `${OTHER}/photos/a.jpg`] });
    expect(out.status).toBe(400);
    expect(download).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });
});

describe('configuration', () => {
  it.each([
    ['no provider', { IMAGE_API_KEY: 'k' }],
    ['an unknown provider', { IMAGE_PROVIDER: 'nope', IMAGE_API_KEY: 'k' }],
    ['no key', { IMAGE_PROVIDER: 'openai' }],
    ['a blank key', { IMAGE_PROVIDER: 'openai', IMAGE_API_KEY: '  ' }],
  ])('answers 503 image_unavailable with %s, without counting the call or reading photos', async (_n, env) => {
    const hit = jest.fn(async () => 0);
    const { fetch, calls } = fakeFetch(OK);
    const out = await run(deps({ env: () => env, hit, fetch }));
    expect(out.status).toBe(503);
    expect(json(out)).toEqual({ error: 'image_unavailable' });
    expect(hit).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('uses IMAGE_MODEL when set and the adapter\'s default otherwise', async () => {
    const first = fakeFetch(OK);
    await run(deps({ fetch: first.fetch, env: () => ({ IMAGE_PROVIDER: 'openai', IMAGE_API_KEY: 'k', IMAGE_MODEL: 'my-model' }) }));
    expect(Array.from(first.calls[0].init?.body as Uint8Array).map((b) => String.fromCharCode(b)).join('')).toContain('my-model');
    const second = fakeFetch(OK);
    await run(deps({ fetch: second.fetch }));
    expect(Array.from(second.calls[0].init?.body as Uint8Array).map((b) => String.fromCharCode(b)).join('')).toContain('gpt-image');
  });

  it('picks the provider from IMAGE_PROVIDER', async () => {
    const { fetch, calls } = fakeFetch([reply(200, { images: [{ url: `data:image/png;base64,${PNG_B64}` }] })]);
    const out = await run(deps({ fetch, env: () => ({ IMAGE_PROVIDER: 'fal', IMAGE_API_KEY: 'k' }) }));
    expect(out.status).toBe(200);
    expect(calls[0].url).toBe('https://fal.run/fal-ai/flux-pro/kontext');
  });
});

describe('input validation', () => {
  it('answers 400 for a body that is not JSON, and for a bad shape', async () => {
    expect((await run(deps(), 'not json')).status).toBe(400);
    expect((await run(deps(), { photos: 'x' })).status).toBe(400);
    expect((await run(deps(), { ...goodBody(), goals: [] })).status).toBe(400);
  });

  it('answers 413 for a body over the limit, by header or by size', async () => {
    expect((await run(deps(), goodBody(), { authorization: 'Bearer good', 'content-length': '999999' })).status).toBe(413);
    expect((await run(deps(), { ...goodBody(), pad: 'x'.repeat(5000) })).status).toBe(413);
  });

  it('never leaks why in the response', async () => {
    const out = await run(deps(), { photos: ['../../etc/passwd'], goals: [] });
    expect(json(out)).toEqual({ error: 'bad_request' });
  });
});

describe('photos', () => {
  it('answers 422 photos_missing when a photo is not in the bucket', async () => {
    const out = await run(deps({ storage: memoryStorage({ [photoPaths()[0]]: JPEG }).storage }));
    expect(out.status).toBe(422);
    expect(json(out)).toEqual({ error: 'photos_missing' });
  });

  it('answers 422 photos_unreadable for a file that is not an image, whatever its name says', async () => {
    const html = Uint8Array.from([60, 104, 116, 109, 108, 62, 1, 2, 3, 4, 5, 6]);
    const out = await run(deps({ storage: memoryStorage({ [photoPaths()[0]]: JPEG, [photoPaths()[1]]: html }).storage }));
    expect(json(out)).toEqual({ error: 'photos_unreadable' });
  });

  it('answers 422 photos_unreadable for a photo over the size limit', async () => {
    const big = new Uint8Array(6_000_001);
    big.set([0xff, 0xd8, 0xff]);
    const out = await run(deps({ storage: memoryStorage({ [photoPaths()[0]]: JPEG, [photoPaths()[1]]: big }).storage }));
    expect(json(out)).toEqual({ error: 'photos_unreadable' });
  });
});

describe('rate limits', () => {
  it('counts the images asked for, and answers 429 with Retry-After when over', async () => {
    const hit = jest.fn(async () => 1800);
    const { fetch, calls } = fakeFetch(OK);
    const body = { ...goodBody(), goals: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }] };
    const out = await run(deps({ hit, fetch }), body);
    expect(hit).toHaveBeenCalledWith(USER, 3, RATE_LIMITS);
    expect(out.status).toBe(429);
    expect(out.headers['Retry-After']).toBe('1800');
    expect(json(out)).toEqual({ error: 'rate_limited' });
    expect(calls).toHaveLength(0);
  });

  it('falls back to the in-isolate limiter when the database call fails, and still limits', async () => {
    const limits = { perHour: 2, perDay: 10 };
    const d = deps({ hit: async () => { throw new Error('db down'); }, limits, fetch: fakeFetch(OK).fetch });
    const handle = createSelfieHandler(d);
    const body = { ...goodBody(), goals: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] };
    expect((await handle(request(body))).status).toBe(200);
    expect((await handle(request(body))).status).toBe(429);
  });

  it('falls back when the database answers nonsense', async () => {
    const out = await run(deps({ hit: async () => 'yes' }));
    expect(out.status).toBe(200);
  });
});

describe('provider failures', () => {
  it('maps a refusal to 422 moderation', async () => {
    const out = await run(deps({ fetch: fakeFetch([reply(400, { error: { code: 'moderation_blocked' } })]).fetch }));
    expect(out.status).toBe(422);
    expect(json(out)).toEqual({ error: 'moderation' });
  });

  it('maps a bad key or no credit to 503 image_unavailable, so the app can use its bundled pictures', async () => {
    const out = await run(deps({ fetch: fakeFetch([reply(401, {})]).fetch }));
    expect(out.status).toBe(503);
    expect(json(out)).toEqual({ error: 'image_unavailable' });
  });

  it('maps a provider failure to 502 upstream_error', async () => {
    const out = await run(deps({ fetch: fakeFetch([reply(500, {})]).fetch }));
    expect(out.status).toBe(502);
  });

  it('returns what worked when only some goals failed', async () => {
    let n = 0;
    const { fetch } = fakeFetch(() => (n++ === 0 ? reply(500, {}) : OK()));
    const body = { ...goodBody(), goals: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] };
    const out = await run(deps({ fetch }), body);
    expect(out.status).toBe(200);
    expect(json(out).results).toHaveLength(1);
  });

  it('answers 500 internal, with no detail, when storage fails', async () => {
    const m = memoryStorage({ [photoPaths()[0]]: JPEG, [photoPaths()[1]]: JPEG });
    m.storage.upload = async () => { throw new Error('bucket exploded'); };
    const out = await run(deps({ storage: m.storage }));
    expect(out.status).toBe(500);
    expect(out.body).not.toContain('exploded');
  });

  it('never puts the key, the photos or a provider message in a log line', async () => {
    const lines: string[] = [];
    await run(deps({ fetch: fakeFetch([reply(401, { error: { message: 'bad key key-123' } })]).fetch, log: (l) => lines.push(JSON.stringify(l)) }));
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('key-123');
    expect(lines[0]).not.toContain(photoPaths()[0]);
  });
});

describe('ratelimit helpers', () => {
  const limits = { perHour: 8, perDay: 24 };

  it('decides by cost, the day first', () => {
    expect(decide({ hour: 4, day: 4 }, 4, limits, NOW)).toEqual({ allowed: true });
    expect(decide({ hour: 5, day: 5 }, 4, limits, NOW)).toMatchObject({ allowed: false, scope: 'hour' });
    expect(decide({ hour: 0, day: 22 }, 4, limits, NOW)).toMatchObject({ allowed: false, scope: 'day' });
    expect(decide({ hour: 8, day: 24 }, 1, limits, NOW)).toMatchObject({ scope: 'day' });
  });

  it('reads the database answer', () => {
    expect(readHit(0)).toEqual({ allowed: true });
    expect(readHit(90)).toMatchObject({ allowed: false, scope: 'hour', retryAfter: 90 });
    expect(readHit(7200)).toMatchObject({ scope: 'day' });
    for (const bad of [null, undefined, 'x', -1, NaN, {}]) expect(readHit(bad)).toBeNull();
  });

  it('limits per user, resets on a new hour, and forgets the oldest users', () => {
    const m = createMemoryLimiter(2);
    expect(m.hit('a', 8, limits, NOW).allowed).toBe(true);
    expect(m.hit('a', 1, limits, NOW).allowed).toBe(false);
    expect(m.hit('b', 1, limits, NOW).allowed).toBe(true);
    expect(m.hit('a', 1, limits, NOW + 3_600_000).allowed).toBe(true);
    m.hit('c', 1, limits, NOW);
    m.hit('d', 1, limits, NOW);
    expect(m.size()).toBe(2);
  });
});
