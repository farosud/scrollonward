/**
 * What every image provider adapter shares: the interface, its errors and the
 * helpers that read a provider's answer. Adapters import this file; the choice
 * of adapter is in `provider.ts`.
 */
import { base64Decode, sniffImage, type ImageMime } from './bytes.ts';

export type FetchInit = { method?: string; headers?: Record<string, string>; body?: string | Uint8Array };
export type FetchResponse = {
  status: number;
  ok: boolean;
  headers?: { get(name: string): string | null };
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
};
export type FetchLike = (url: string, init?: FetchInit) => Promise<FetchResponse>;

export type Photo = { mime: ImageMime; bytes: Uint8Array };
export type GeneratedImage = { bytes: Uint8Array; mime: ImageMime };

export type GenerateRequest = {
  prompt: string;
  /** The reference photos of the person, one to four. Adapters whose model takes one image use the first. */
  photos: Photo[];
  model: string;
  apiKey: string;
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
};

export interface ImageProvider {
  readonly id: string;
  /** Used when IMAGE_MODEL is not set. A suggestion: model names change, so set IMAGE_MODEL on purpose. */
  readonly defaultModel: string;
  generate(req: GenerateRequest): Promise<GeneratedImage>;
}

/**
 * refused: the provider's safety check said no (the picture or the photos).
 * unavailable: the key is wrong, out of credit, or the model is not served: nothing a retry fixes.
 * upstream: the provider failed or is busy. bad_output: it answered, but not with an image.
 */
export type ProviderErrorKind = 'refused' | 'unavailable' | 'upstream' | 'bad_output';

export class ProviderError extends Error {
  constructor(
    readonly kind: ProviderErrorKind,
    detail?: string,
  ) {
    super(detail ? `${kind}: ${detail}` : kind);
    this.name = 'ProviderError';
  }
}

const SAFETY = /safety|moderation|content[_ -]?polic|nsfw|flagged|prohibited|blocked|sensitive/i;

/** A provider's non-2xx answer, as a ProviderError. Reads the body only to tell a refusal from a failure; none of it is kept. */
export async function failure(res: FetchResponse): Promise<ProviderError> {
  let text = '';
  try {
    text = JSON.stringify(await res.json());
  } catch {
    text = '';
  }
  if (res.status === 401 || res.status === 402 || res.status === 403 || res.status === 404) return new ProviderError('unavailable', `http ${res.status}`);
  if (res.status === 429) return new ProviderError('unavailable', 'http 429');
  if ((res.status === 400 || res.status === 422) && SAFETY.test(text)) return new ProviderError('refused', `http ${res.status}`);
  return new ProviderError('upstream', `http ${res.status}`);
}

export function dataUri(photo: Photo, encode: (b: Uint8Array) => string): string {
  return `data:${photo.mime};base64,${encode(photo.bytes)}`;
}

/** Fetches an image a provider answered with a URL (or a data URI). */
export async function downloadImage(url: string, fetch: FetchLike): Promise<GeneratedImage> {
  if (url.startsWith('data:')) {
    const bytes = base64Decode(url.slice(url.indexOf(',') + 1));
    const mime = sniffImage(bytes);
    if (!mime) throw new ProviderError('bad_output', 'data uri is not an image');
    return { bytes, mime };
  }
  if (!/^https:\/\//.test(url)) throw new ProviderError('bad_output', 'not an https url');
  const res = await fetch(url, { method: 'GET' });
  if (!res.ok) throw new ProviderError('upstream', `download ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime) throw new ProviderError('bad_output', 'download is not an image');
  return { bytes, mime };
}

/** An image the provider answered with inline, as base64. */
export function imageFromBase64(data: string): GeneratedImage {
  const bytes = base64Decode(data);
  const mime = sniffImage(bytes);
  if (!mime) throw new ProviderError('bad_output', 'not an image');
  return { bytes, mime };
}
