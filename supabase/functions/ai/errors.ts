/**
 * Every way a request can fail, as one short code the client can act on.
 * The body is always `{ "error": "<code>" }`: no detail, no upstream text and
 * never a key. Whatever the code, the app falls back to its local guesser.
 */
export type AiErrorCode =
  | 'bad_request'
  | 'payload_too_large'
  | 'method_not_allowed'
  | 'unauthorized'
  | 'rate_limited'
  | 'ai_unavailable'
  | 'upstream_error'
  | 'bad_model_output'
  | 'blocked'
  | 'internal';

export const STATUS: Record<AiErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  method_not_allowed: 405,
  payload_too_large: 413,
  // The model, or the safety check behind it, would not write for this input.
  blocked: 422,
  rate_limited: 429,
  internal: 500,
  // The model answered, but not with what the schema asks for.
  bad_model_output: 502,
  upstream_error: 502,
  // No key set, or the model is not reachable for us right now.
  ai_unavailable: 503,
};

export class AiError extends Error {
  readonly code: AiErrorCode;
  /** Seconds, for `Retry-After`. */
  readonly retryAfter?: number;

  constructor(code: AiErrorCode, opts: { retryAfter?: number; detail?: string } = {}) {
    // `detail` is for logs only: it never reaches the response.
    super(opts.detail ? `${code}: ${opts.detail}` : code);
    this.name = 'AiError';
    this.code = code;
    if (opts.retryAfter !== undefined) this.retryAfter = opts.retryAfter;
  }
}

/** What an HTTP status from the model API means for our caller. */
export function upstreamError(status: number): AiError {
  // The key is wrong, has no access, or the pinned model id is not served: nothing a retry fixes.
  if (status === 401 || status === 403 || status === 404) return new AiError('ai_unavailable', { detail: `upstream ${status}` });
  // The project's own quota at the model API: ask again in a while.
  if (status === 429) return new AiError('ai_unavailable', { retryAfter: 30, detail: 'upstream 429' });
  return new AiError('upstream_error', { detail: `upstream ${status}` });
}

export type HttpError = { status: number; body: { error: AiErrorCode }; headers: Record<string, string> };

/** Anything thrown becomes a clean response. An unknown error says nothing about itself. */
export function toHttp(error: unknown): HttpError {
  const known = error instanceof AiError ? error : new AiError('internal');
  const headers: Record<string, string> = {};
  if (known.retryAfter !== undefined) headers['Retry-After'] = String(Math.max(1, Math.ceil(known.retryAfter)));
  return { status: STATUS[known.code], body: { error: known.code }, headers };
}
