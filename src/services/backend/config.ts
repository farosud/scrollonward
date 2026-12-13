/**
 * Backend configuration, read from the two public env vars. Both are needed:
 * with either one missing the app is local-only and never opens a connection.
 *
 * The key slot holds the project's publishable (anon) key. That key is meant to
 * ship in the bundle; what protects the data is row level security. A secret
 * key must never be put here, so one that looks secret is refused.
 */
export type BackendConfig = { url: string; anonKey: string };

export type BackendConfigResult =
  | { configured: true; config: BackendConfig }
  | { configured: false; reason: string };

export function readBackendConfig(): BackendConfigResult {
  // Direct references, so Expo inlines them at build time.
  const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
  const anonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  if (!url || !anonKey) return { configured: false, reason: 'Backend not configured' };
  if (!/^https?:\/\/\S+$/i.test(url)) return { configured: false, reason: 'Backend URL is not a valid address' };
  if (!isPublicKey(anonKey)) return { configured: false, reason: 'Backend key is not a publishable key' };
  return { configured: true, config: { url: url.replace(/\/+$/, ''), anonKey } };
}

/** False for a key that grants more than a signed-out visitor gets (new `sb_secret_` keys, or a JWT whose role is not `anon`). */
export function isPublicKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return false;
  const parts = key.split('.');
  if (parts.length !== 3) return true;
  try {
    const body = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(globalThis.atob(body)) as { role?: unknown };
    return typeof claims.role !== 'string' || claims.role === 'anon';
  } catch {
    // Not a readable token: nothing says it is secret.
    return true;
  }
}
