import { base64Encode } from '../bytes.ts';
import { ProviderError, type GenerateRequest, type Photo } from '../common.ts';
import { PROVIDERS, createProvider } from '../provider.ts';
import { JPEG, PNG, PNG_B64, fakeFetch, reply } from './helpers.ts';

const photos: Photo[] = [{ mime: 'image/jpeg', bytes: JPEG }, { mime: 'image/jpeg', bytes: Uint8Array.from([0xff, 0xd8, 0xff, 9]) }];

function req(fetch: GenerateRequest['fetch'], over: Partial<GenerateRequest> = {}): GenerateRequest {
  return { prompt: 'a prompt', photos, model: 'the-model', apiKey: 'KEY', fetch, sleep: async () => undefined, ...over };
}

const text = (body: unknown) => (typeof body === 'string' ? body : Array.from(body as Uint8Array).map((b) => String.fromCharCode(b)).join(''));

async function failureOf(promise: Promise<unknown>): Promise<ProviderError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ProviderError) return error;
    throw error;
  }
  throw new Error('Expected a ProviderError.');
}

describe('createProvider (IMAGE_PROVIDER selection)', () => {
  it('has the five providers and picks each by name, in any case', () => {
    expect([...PROVIDERS]).toEqual(['openai', 'gemini', 'replicate', 'fal', 'openrouter']);
    for (const id of PROVIDERS) expect(createProvider(id)?.id).toBe(id);
    expect(createProvider(' OpenAI ')?.id).toBe('openai');
    expect(createProvider('FAL')?.id).toBe('fal');
  });

  it('is null for nothing or an unknown provider', () => {
    expect(createProvider(undefined)).toBeNull();
    expect(createProvider('')).toBeNull();
    expect(createProvider('midjourney')).toBeNull();
  });

  it('gives every provider a default model', () => {
    for (const id of PROVIDERS) expect(createProvider(id)!.defaultModel.length).toBeGreaterThan(3);
  });
});

describe('openai', () => {
  const p = createProvider('openai')!;

  it('posts a multipart edit with every photo and the key as a bearer token, and decodes the image', async () => {
    const { fetch, calls } = fakeFetch([reply(200, { data: [{ b64_json: PNG_B64 }] })]);
    const out = await p.generate(req(fetch));
    expect(out.mime).toBe('image/png');
    expect(Array.from(out.bytes)).toEqual(Array.from(PNG));
    expect(calls[0].url).toBe('https://api.openai.com/v1/images/edits');
    expect(calls[0].init?.headers?.Authorization).toBe('Bearer KEY');
    expect(calls[0].init?.headers?.['Content-Type']).toMatch(/^multipart\/form-data; boundary=/);
    const body = text(calls[0].init?.body);
    expect(body).toContain('name="model"\r\n\r\nthe-model');
    expect(body).toContain('name="prompt"\r\n\r\na prompt');
    expect(body.match(/name="image\[\]"/g)).toHaveLength(2);
    expect(body).not.toContain('input_fidelity');
  });

  it('asks for high input fidelity only with the model that documents it', async () => {
    const { fetch, calls } = fakeFetch([reply(200, { data: [{ b64_json: PNG_B64 }] })]);
    await p.generate(req(fetch, { model: 'gpt-image-1.5' }));
    expect(text(calls[0].init?.body)).toContain('name="input_fidelity"\r\n\r\nhigh');
  });

  it('turns a moderation block into a refusal', async () => {
    const { fetch } = fakeFetch([reply(400, { error: { code: 'moderation_blocked', message: 'Your request was rejected by the safety system.' } })]);
    expect((await failureOf(p.generate(req(fetch)))).kind).toBe('refused');
  });

  it.each([[401, 'unavailable'], [403, 'unavailable'], [429, 'unavailable'], [500, 'upstream'], [400, 'upstream']])('maps http %i to %s', async (status, kind) => {
    const { fetch } = fakeFetch([reply(status, { error: { message: 'x' } })]);
    expect((await failureOf(p.generate(req(fetch)))).kind).toBe(kind);
  });

  it('rejects an answer with no image', async () => {
    const { fetch } = fakeFetch([reply(200, { data: [] })]);
    expect((await failureOf(p.generate(req(fetch)))).kind).toBe('bad_output');
  });

  it('rejects an answer that is not an image', async () => {
    const { fetch } = fakeFetch([reply(200, { data: [{ b64_json: base64Encode(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])) }] })]);
    expect((await failureOf(p.generate(req(fetch)))).kind).toBe('bad_output');
  });

  it('never puts the key in an error', async () => {
    const { fetch } = fakeFetch([reply(401, { error: { message: 'Incorrect API key provided: KEY' } })]);
    expect((await failureOf(p.generate(req(fetch)))).message).not.toContain('KEY');
  });
});

describe('gemini', () => {
  const p = createProvider('gemini')!;
  const ok = { candidates: [{ content: { parts: [{ text: 'here' }, { inlineData: { mimeType: 'image/png', data: PNG_B64 } }] } }] };

  it('posts generateContent with inline photos, the key in a header (not the URL), and reads the image part', async () => {
    const { fetch, calls } = fakeFetch([reply(200, ok)]);
    const out = await p.generate(req(fetch));
    expect(out.mime).toBe('image/png');
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/the-model:generateContent');
    expect(calls[0].url).not.toContain('KEY');
    expect(calls[0].init?.headers?.['x-goog-api-key']).toBe('KEY');
    const body = JSON.parse(text(calls[0].init?.body));
    expect(body.contents[0].parts[0]).toEqual({ text: 'a prompt' });
    expect(body.contents[0].parts).toHaveLength(3);
    expect(body.contents[0].parts[1].inline_data.mime_type).toBe('image/jpeg');
    expect(body.generationConfig.responseModalities).toEqual(['IMAGE']);
  });

  it('refuses when the prompt is blocked or the finish reason is a safety one', async () => {
    expect((await failureOf(p.generate(req(fakeFetch([reply(200, { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } })]).fetch)))).kind).toBe('refused');
    expect((await failureOf(p.generate(req(fakeFetch([reply(200, { candidates: [{ finishReason: 'IMAGE_SAFETY' }] })]).fetch)))).kind).toBe('refused');
  });

  it('is bad output when there is text but no image', async () => {
    const { fetch } = fakeFetch([reply(200, { candidates: [{ content: { parts: [{ text: 'sorry' }] }, finishReason: 'STOP' }] })]);
    expect((await failureOf(p.generate(req(fetch)))).kind).toBe('bad_output');
  });

  it('maps a bad key to unavailable', async () => {
    expect((await failureOf(p.generate(req(fakeFetch([reply(403, {})]).fetch)))).kind).toBe('unavailable');
  });
});

describe('replicate', () => {
  const p = createProvider('replicate')!;

  it('posts to the model endpoint asking to wait, sends the first photo as a data URI, and downloads the output', async () => {
    const { fetch, calls } = fakeFetch([
      reply(201, { status: 'succeeded', output: 'https://replicate.delivery/out.png' }),
      reply(200, {}, PNG),
    ]);
    const out = await p.generate(req(fetch, { model: 'black-forest-labs/flux-kontext-pro' }));
    expect(out.mime).toBe('image/png');
    expect(calls[0].url).toBe('https://api.replicate.com/v1/models/black-forest-labs/flux-kontext-pro/predictions');
    expect(calls[0].init?.headers?.Prefer).toBe('wait=60');
    expect(calls[0].init?.headers?.Authorization).toBe('Bearer KEY');
    const body = JSON.parse(text(calls[0].init?.body));
    expect(body.input.prompt).toBe('a prompt');
    expect(body.input.input_image).toBe(`data:image/jpeg;base64,${base64Encode(JPEG)}`);
    expect(calls[1].url).toBe('https://replicate.delivery/out.png');
    expect(calls[1].init?.headers).toBeUndefined();
  });

  it('uses /v1/predictions with a version for owner/name:version', async () => {
    const { fetch, calls } = fakeFetch([reply(201, { status: 'succeeded', output: ['https://replicate.delivery/o.png'] }), reply(200, {}, PNG)]);
    await p.generate(req(fetch, { model: 'owner/name:abc123' }));
    expect(calls[0].url).toBe('https://api.replicate.com/v1/predictions');
    expect(JSON.parse(text(calls[0].init?.body)).version).toBe('abc123');
  });

  it('polls until the prediction is done', async () => {
    const get = 'https://api.replicate.com/v1/predictions/p1';
    const sleeps: number[] = [];
    const { fetch, calls } = fakeFetch([
      reply(201, { status: 'starting', urls: { get } }),
      reply(200, { status: 'processing', urls: { get } }),
      reply(200, { status: 'succeeded', output: 'https://replicate.delivery/o.png' }),
      reply(200, {}, PNG),
    ]);
    const out = await p.generate(req(fetch, { sleep: async (ms) => void sleeps.push(ms) }));
    expect(out.mime).toBe('image/png');
    expect(calls.map((c) => c.url)).toEqual([expect.any(String), get, get, 'https://replicate.delivery/o.png']);
    expect(sleeps).toHaveLength(2);
  });

  it('does not follow a poll URL that is not Replicate\'s', async () => {
    const { fetch, calls } = fakeFetch([reply(201, { status: 'processing', urls: { get: 'https://evil.example/x' } })]);
    expect((await failureOf(p.generate(req(fetch)))).kind).toBe('upstream');
    expect(calls).toHaveLength(1);
  });

  it('refuses a flagged output and fails soft on other failures', async () => {
    expect((await failureOf(p.generate(req(fakeFetch([reply(201, { status: 'failed', error: 'NSFW content detected' })]).fetch)))).kind).toBe('refused');
    expect((await failureOf(p.generate(req(fakeFetch([reply(201, { status: 'failed', error: 'GPU out of memory' })]).fetch)))).kind).toBe('upstream');
  });

  it('will not download from a non-https url', async () => {
    const { fetch } = fakeFetch([reply(201, { status: 'succeeded', output: 'http://replicate.delivery/o.png' })]);
    expect((await failureOf(p.generate(req(fetch)))).kind).toBe('bad_output');
  });
});

describe('fal', () => {
  const p = createProvider('fal')!;

  it('posts to fal.run with a Key header and one image_url, and downloads the image', async () => {
    const { fetch, calls } = fakeFetch([reply(200, { images: [{ url: 'https://v3.fal.media/o.png' }] }), reply(200, {}, PNG)]);
    const out = await p.generate(req(fetch, { model: 'fal-ai/flux-pro/kontext' }));
    expect(out.mime).toBe('image/png');
    expect(calls[0].url).toBe('https://fal.run/fal-ai/flux-pro/kontext');
    expect(calls[0].init?.headers?.Authorization).toBe('Key KEY');
    const body = JSON.parse(text(calls[0].init?.body));
    expect(body.image_url).toMatch(/^data:image\/jpeg;base64,/);
    expect(body.image_urls).toBeUndefined();
  });

  it('sends every photo to a /multi endpoint', async () => {
    const { fetch, calls } = fakeFetch([reply(200, { images: [{ url: 'https://v3.fal.media/o.png' }] }), reply(200, {}, PNG)]);
    await p.generate(req(fetch, { model: 'fal-ai/flux-pro/kontext/multi' }));
    expect(JSON.parse(text(calls[0].init?.body)).image_urls).toHaveLength(2);
  });

  it('accepts a data URI answer', async () => {
    const { fetch } = fakeFetch([reply(200, { images: [{ url: `data:image/png;base64,${PNG_B64}` }] })]);
    expect((await p.generate(req(fetch))).mime).toBe('image/png');
  });

  it('refuses an NSFW flag and reports a missing image', async () => {
    expect((await failureOf(p.generate(req(fakeFetch([reply(200, { images: [{ url: 'https://x/o.png' }], has_nsfw_concepts: [true] })]).fetch)))).kind).toBe('refused');
    expect((await failureOf(p.generate(req(fakeFetch([reply(200, { images: [] })]).fetch)))).kind).toBe('bad_output');
  });

  it('maps a bad key to unavailable', async () => {
    expect((await failureOf(p.generate(req(fakeFetch([reply(401, {})]).fetch)))).kind).toBe('unavailable');
  });
});
