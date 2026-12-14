/**
 * The `selfie` Edge Function (Deno): "future you" pictures from the user's
 * photos. The only file here that uses Deno globals or a remote import; it is
 * excluded from the repo's tsc and eslint runs. The logic is in the files next
 * to it, which jest tests in Node.
 *
 * Secrets (`supabase secrets set`, never in the app, never committed):
 *   IMAGE_PROVIDER   openai | gemini | replicate | fal | openrouter. Without it every call answers 503 image_unavailable.
 *   IMAGE_API_KEY    the provider's API key. Same. For openrouter, OPENROUTER_API_KEY is used when this is not set.
 *   IMAGE_MODEL      optional. Overrides the adapter's default model (or fal endpoint).
 * Provided by Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

import { createSelfieHandler } from './handler.ts';
import { createMemoryLimiter } from './ratelimit.ts';
import { BUCKET } from './schema.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

// Service role: used to check the caller's token, count the call and read and write the private bucket.
// It never leaves this function, and the handler only reads paths inside the caller's own folder.
const admin = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

/** A provider call that hangs must not hold the function until the platform kills it. */
const PROVIDER_TIMEOUT_MS = 100_000;

const handle = createSelfieHandler({
  env: () => ({ IMAGE_PROVIDER: Deno.env.get('IMAGE_PROVIDER'), IMAGE_API_KEY: Deno.env.get('IMAGE_API_KEY'), IMAGE_MODEL: Deno.env.get('IMAGE_MODEL'), OPENROUTER_API_KEY: Deno.env.get('OPENROUTER_API_KEY') }),
  async getUser(token) {
    if (!admin) return null;
    const { data, error } = await admin.auth.getUser(token);
    return error ? null : (data.user?.id ?? null);
  },
  async hit(userId, cost, limits) {
    if (!admin) throw new Error('no service client');
    const { data, error } = await admin.rpc('selfie_hit', { p_user: userId, p_cost: cost, p_limit_hour: limits.perHour, p_limit_day: limits.perDay });
    if (error) throw new Error('selfie_hit failed');
    return data;
  },
  memory: createMemoryLimiter(),
  storage: {
    async download(path) {
      if (!admin) return null;
      const { data, error } = await admin.storage.from(BUCKET).download(path);
      return error || !data ? null : new Uint8Array(await data.arrayBuffer());
    },
    async upload(path, bytes, mime) {
      if (!admin) throw new Error('no service client');
      const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
      if (error) throw new Error('upload failed');
    },
    async signUrl(path, seconds) {
      if (!admin) return null;
      const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, seconds);
      return error ? null : (data?.signedUrl ?? null);
    },
  },
  fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) }),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  log: (line) => console.log(JSON.stringify({ fn: 'selfie', ...line })),
});

Deno.serve(async (req) => {
  const out = await handle(req);
  return new Response(out.body, { status: out.status, headers: out.headers });
});
