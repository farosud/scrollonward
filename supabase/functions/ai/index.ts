/**
 * The `ai` Edge Function (Deno). This is the only file here that uses Deno
 * globals or a remote import; it is excluded from the repo's tsc and eslint
 * runs. All the logic is in the files next to it, which jest tests in Node.
 *
 * Secrets (set with `supabase secrets set`, never in the app):
 *   AI_PROVIDER        optional. "local", "gemini" (the default), "anthropic"
 *                      (Claude Fable 5.2, direct) or "openrouter". Unset, see provider.ts.
 *   GEMINI_API_KEY     required for Gemini. Without the chosen provider's key
 *                      every call answers 503 ai_unavailable.
 *   GEMINI_MODEL       optional. Overrides DEFAULT_MODEL in gemini.ts.
 *   ANTHROPIC_API_KEY  required for Anthropic.
 *   ANTHROPIC_MODEL    optional. Overrides DEFAULT_ANTHROPIC_MODEL in anthropic.ts.
 *   OPENROUTER_API_KEY required for OpenRouter.
 *   OPENROUTER_MODEL   optional. Overrides DEFAULT_OPENROUTER_MODEL in openrouter.ts.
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
  env: () => ({
    GEMINI_API_KEY: Deno.env.get('GEMINI_API_KEY'),
    GEMINI_MODEL: Deno.env.get('GEMINI_MODEL'),
    ANTHROPIC_API_KEY: Deno.env.get('ANTHROPIC_API_KEY'),
    ANTHROPIC_MODEL: Deno.env.get('ANTHROPIC_MODEL'),
    OPENROUTER_API_KEY: Deno.env.get('OPENROUTER_API_KEY'),
    OPENROUTER_MODEL: Deno.env.get('OPENROUTER_MODEL'),
    AI_PROVIDER: Deno.env.get('AI_PROVIDER'),
  }),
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
