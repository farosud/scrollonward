/**
 * The `ai` Edge Function (Deno). This is the only file here that uses Deno
 * globals or a remote import; it is excluded from the repo's tsc and eslint
 * runs. All the logic is in the files next to it, which jest tests in Node.
 *
 * Secrets (set with `supabase secrets set`, never in the app):
 *   GEMINI_API_KEY   required. Without it every call answers 503 ai_unavailable.
 *   GEMINI_MODEL     optional. Overrides DEFAULT_MODEL in gemini.ts.
 * Provided by Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

import { createAiHandler } from './handler.ts';
import { createMemoryLimiter } from './ratelimit.ts';
import { AI_TAXONOMY } from './taxonomy.generated.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

// Service role: used only to check the caller's token and to count the call. It never leaves this function.
const admin = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

const handle = createAiHandler({
  env: () => ({ GEMINI_API_KEY: Deno.env.get('GEMINI_API_KEY'), GEMINI_MODEL: Deno.env.get('GEMINI_MODEL') }),
  // verify_jwt already refused anything unsigned. This also turns away the bare anon key, which has no user.
  async getUser(token) {
    if (!admin) return null;
    const { data, error } = await admin.auth.getUser(token);
    return error ? null : (data.user?.id ?? null);
  },
  async hit(userId, op, limits) {
    if (!admin) throw new Error('no service client');
    const { data, error } = await admin.rpc('ai_hit', {
      p_user: userId,
      p_op: op,
      p_limit_minute: limits.perMinute,
      p_limit_day: limits.perDay,
    });
    if (error) throw new Error('ai_hit failed');
    return data;
  },
  memory: createMemoryLimiter(),
  fetch: (url, init) => fetch(url, init),
  now: () => Date.now(),
  taxonomy: AI_TAXONOMY,
  log: (line) => console.log(JSON.stringify({ fn: 'ai', ...line })),
});

Deno.serve(async (req) => {
  const out = await handle(req);
  return new Response(out.body, { status: out.status, headers: out.headers });
});
