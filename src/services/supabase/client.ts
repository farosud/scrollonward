/**
 * The one shared Supabase client. Everything in the app that talks to
 * Supabase gets it from here, so there is one auth session and one place that
 * reads the two public env vars.
 *
 * Kept small on purpose: another branch (so/supabase-backend) adds the full
 * backend client. If both land, keep one module and this signature:
 * `getSupabase(): SupabaseClient | null`.
 *
 * The anon key is public by design (it ships in every Supabase app and is
 * guarded by row level security). No other key belongs in the app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

let client: SupabaseClient | null = null;
let override: SupabaseClient | null | undefined;

/**
 * Lazy: nothing is created until the first call, and nothing at all when
 * EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY is missing (then
 * it returns null and the caller runs without a backend).
 */
export function getSupabase(): SupabaseClient | null {
  if (override !== undefined) return override;
  if (client) return client;
  const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
  const anonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  if (!url || !anonKey) return null;
  // The static web export renders on a server, where there is no storage and no user: no client there.
  if (Platform.OS === 'web' && typeof window === 'undefined') return null;
  try {
    client = createClient(url, anonKey, {
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  } catch {
    // A malformed URL in the env must not take the app down: it runs without a backend.
    return null;
  }
  return client;
}

/** Tests only: a fake client, `null` for "not configured", or `undefined` to go back to the env. */
export function setSupabaseForTests(next: SupabaseClient | null | undefined): void {
  override = next;
  client = null;
}
