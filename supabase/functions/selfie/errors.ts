/**
 * Every way a request can fail, as one short code the app can act on. The body
 * is always `{ "error": "<code>" }`: no detail, no provider text, never a key.
 */
export type SelfieErrorCode =
  | 'bad_request'
  | 'payload_too_large'
  | 'method_not_allowed'
  | 'unauthorized'
  | 'rate_limited'
  /** No provider or key configured (or the provider refuses our key): the app falls back to its bundled pictures. */
  | 'image_unavailable'
  /** A photo named in the request is not in the user's folder. */
  | 'photos_missing'
  /** A photo is not a JPEG, PNG or WebP, or is too big. */
  | 'photos_unreadable'
  /** The provider's safety check refused the photos or the picture. */
  | 'moderation'
  | 'upstream_error'
  | 'internal';

export const STATUS: Record<SelfieErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  method_not_allowed: 405,
  payload_too_large: 413,
  photos_missing: 422,
  photos_unreadable: 422,
  moderation: 422,
  rate_limited: 429,
  internal: 500,
  upstream_error: 502,
  image_unavailable: 503,
};

export class SelfieFnError extends Error {
  readonly code: SelfieErrorCode;
  /** Seconds, for `Retry-After`. */
  readonly retryAfter?: number;

  constructor(code: SelfieErrorCode, opts: { retryAfter?: number; detail?: string } = {}) {
    // `detail` is for logs only: it never reaches the response.
    super(opts.detail ? `${code}: ${opts.detail}` : code);
    this.name = 'SelfieFnError';
    this.code = code;
    if (opts.retryAfter !== undefined) this.retryAfter = opts.retryAfter;
  }
}

export type HttpError = { status: number; body: { error: SelfieErrorCode }; headers: Record<string, string> };

export function toHttp(error: unknown): HttpError {
  const known = error instanceof SelfieFnError ? error : new SelfieFnError('internal');
  const headers: Record<string, string> = {};
  if (known.retryAfter !== undefined) headers['Retry-After'] = String(Math.max(1, Math.ceil(known.retryAfter)));
  return { status: STATUS[known.code], body: { error: known.code }, headers };
}
