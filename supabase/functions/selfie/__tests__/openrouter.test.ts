import { base64Encode } from '../bytes.ts';
import { ProviderError, type GenerateRequest, type Photo } from '../common.ts';
import { createSelfieHandler } from '../handler.ts';
import { imageUrls } from '../openrouter.ts';
import { PROVIDERS, createProvider } from '../provider.ts';
import { JPEG, PNG, PNG_B64, deps, fakeFetch, goodBody, reply, request } from './helpers.ts';

const photos: Photo[] = [{ mime: 'image/jpeg', bytes: JPEG }];

function req(fetch: GenerateRequest['fetch'], over: Partial<GenerateRequest> = {}): GenerateRequest {
  return { prompt: 'future you', photos, model: 'openai/gpt-5.4-image-2', apiKey: 'ORKEY', fetch, sleep: async () => undefined, ...over };
}

async function failureOf(promise: Promise<unknown>): Promise<ProviderError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ProviderError) return error;
    throw error;
  }
  throw new Error('Expected a ProviderError.');
}

const imageAnswer = (url = 'data:image/png;base64,' + PNG_B64) => ({ choices: [{ message: { role: 'assistant', content: '', images: [{ type: 'image_url', image_url: { url } }] }, finish_reason: 'stop' }] });

describe('openrouter image provider', () => {
  const p = createProvider('openrouter')!;

  it('is selectable as IMAGE_PROVIDER=openrouter and defaults to openai/gpt-5.4-image-2', () => {
    expect([...PROVIDERS]).toContain('openrouter');
    expect(createProvider(' OpenRouter ')?.id).toBe('openrouter');
    expect(p.defaultModel).toBe('openai/gpt-5.4-image-2');
  });

  it('posts chat completions with image and text modalities and the photo as a data URL, and decodes the image', async () => {
    const { fetch, calls } = fakeFetch([reply(200, imageAnswer())]);
    const out = await p.generate(req(fetch));
    expect(out.mime).toBe('image/png');
    expect(Array.from(out.bytes)).toEqual(Array.from(PNG));
    expect(calls[0].url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(calls[0].init?.headers?.Authorization).toBe('Bearer ORKEY');
    const body = JSON.parse(calls[0].init?.body as string);
    expect(body.model).toBe('openai/gpt-5.4-image-2');
    expect(body.modalities).toEqual(['image', 'text']);
    expect(body.messages[0].content[0]).toEqual({ type: 'text', text: 'future you' });
    expect(body.messages[0].content[1]).toEqual({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + base64Encode(JPEG) } });
    expect(calls[0].init?.body as string).not.toContain('ORKEY');
  });

  it('also finds an image in content parts', () => {
    expect(imageUrls({ choices: [{ message: { content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }] } }] })).toEqual(['data:image/png;base64,AAAA']);
    expect(imageUrls({})).toEqual([]);
  });

  it('maps failures: bad key, rate limit, refusal, no image, bad JSON', async () => {
    expect((await failureOf(p.generate(req(fakeFetch([reply(401, {})]).fetch)))).kind).toBe('unavailable');
    expect((await failureOf(p.generate(req(fakeFetch([reply(429, {})]).fetch)))).kind).toBe('unavailable');
    expect((await failureOf(p.generate(req(fakeFetch([reply(200, { error: { code: 402 } })]).fetch)))).kind).toBe('unavailable');
    expect((await failureOf(p.generate(req(fakeFetch([reply(200, { choices: [{ message: { content: '' }, finish_reason: 'content_filter' }] })]).fetch)))).kind).toBe('refused');
    expect((await failureOf(p.generate(req(fakeFetch([reply(200, { choices: [{ message: { content: 'Here you go' } }] })]).fetch)))).kind).toBe('bad_output');
    expect((await failureOf(p.generate(req(fakeFetch([reply(200, imageAnswer('data:text/plain;base64,aGk='))]).fetch)))).kind).toBe('bad_output');
    const notJson = { ...reply(200, {}), json: async () => Promise.reject(new SyntaxError('x')) };
    expect((await failureOf(p.generate(req(fakeFetch([notJson]).fetch)))).kind).toBe('bad_output');
  });
});

describe('the selfie handler key for openrouter', () => {
  it('uses OPENROUTER_API_KEY when IMAGE_PROVIDER=openrouter and IMAGE_API_KEY is not set', async () => {
    const { fetch, calls } = fakeFetch([reply(200, imageAnswer())]);
    const handle = createSelfieHandler(deps({ env: () => ({ IMAGE_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'shared-or-key' }), fetch }));
    const out = await handle(request(goodBody()));
    expect(out.status).toBe(200);
    expect(calls[0].init?.headers?.Authorization).toBe('Bearer shared-or-key');
    expect(JSON.parse(calls[0].init?.body as string).model).toBe('openai/gpt-5.4-image-2');
  });

  it('prefers IMAGE_API_KEY, does not lend OPENROUTER_API_KEY to other providers, and stays unavailable with no key', async () => {
    const a = fakeFetch([reply(200, imageAnswer())]);
    expect((await createSelfieHandler(deps({ env: () => ({ IMAGE_PROVIDER: 'openrouter', IMAGE_API_KEY: 'own', OPENROUTER_API_KEY: 'shared' }), fetch: a.fetch }))(request(goodBody()))).status).toBe(200);
    expect(a.calls[0].init?.headers?.Authorization).toBe('Bearer own');

    const b = fakeFetch([reply(200, {})]);
    const other = await createSelfieHandler(deps({ env: () => ({ IMAGE_PROVIDER: 'openai', OPENROUTER_API_KEY: 'shared' }), fetch: b.fetch }))(request(goodBody()));
    expect([other.status, JSON.parse(other.body ?? '')]).toEqual([503, { error: 'image_unavailable' }]);
    expect(b.calls).toHaveLength(0);

    const c = fakeFetch([reply(200, {})]);
    const none = await createSelfieHandler(deps({ env: () => ({ IMAGE_PROVIDER: 'openrouter' }), fetch: c.fetch }))(request(goodBody()));
    expect([none.status, JSON.parse(none.body ?? '')]).toEqual([503, { error: 'image_unavailable' }]);
    expect(c.calls).toHaveLength(0);
  });
});
