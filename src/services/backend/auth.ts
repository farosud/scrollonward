/**
 * Who the device is to the backend. Every install starts as an anonymous user
 * (a real auth user with no email), so its rows are protected by row level
 * security from the first sync, and can become a full account later without
 * changing user id or losing data.
 *
 * Nothing here throws: a failure comes back as a result the sync engine turns
 * into a status. The functions take the auth client as an argument, so tests
 * pass a fake.
 */

export type AuthUser = { id: string; is_anonymous?: boolean; email?: string | null };
export type AuthSession = { user: AuthUser };
export type AuthFailure = { message: string; status?: number; code?: string; name?: string };

export interface SessionApi {
  getSession(): Promise<{ data: { session: AuthSession | null }; error: AuthFailure | null }>;
  signInAnonymously(): Promise<{ data: { session: AuthSession | null }; error: AuthFailure | null }>;
}

export interface SignOutApi {
  signOut(options: { scope: 'local' }): Promise<{ error: AuthFailure | null }>;
}

export interface LinkEmailApi {
  updateUser(attributes: { email: string }): Promise<{ data: { user: AuthUser | null }; error: AuthFailure | null }>;
}

type IdTokenCredentials = { provider: 'apple'; token: string; nonce?: string };
type IdTokenResponse = { data: { session: AuthSession | null }; error: AuthFailure | null };

export interface LinkAppleApi {
  getSession: SessionApi['getSession'];
  linkIdentity(credentials: IdTokenCredentials): Promise<IdTokenResponse>;
  signInWithIdToken(credentials: IdTokenCredentials): Promise<IdTokenResponse>;
}

export type SessionResult =
  | { ok: true; userId: string; anonymous: boolean; email: string | null }
  /** `local-only`: the project will not sign this device in (ask again on the next start or foreground). `offline`: no network. `error`: anything else. */
  | { ok: false; status: 'local-only' | 'offline' | 'error'; reason: string };

export type LinkResult = { ok: true; userId: string } | { ok: false; reason: string };

/**
 * Reuses the stored session, otherwise signs in anonymously. With anonymous
 * sign-ins turned off in the dashboard (HTTP 422) the answer is `local-only`
 * and the app carries on with local storage alone.
 */
export async function ensureSession(auth: SessionApi): Promise<SessionResult> {
  try {
    const stored = await auth.getSession();
    if (stored.data.session) return signedIn(stored.data.session);
    // A stored session that could not be refreshed is not "no session": signing in
    // anonymously here would swap the user for a new, empty one.
    if (stored.error) return failed(stored.error, 'error');
    const made = await auth.signInAnonymously();
    if (made.data.session) return signedIn(made.data.session);
    if (made.error) return failed(made.error, 'local-only');
    return { ok: false, status: 'local-only', reason: 'Sign-in returned no session' };
  } catch (e) {
    return failed(asFailure(e), 'error');
  }
}

/** Ends the session on this device only. Never throws. */
export async function signOutLocal(auth: SignOutApi): Promise<void> {
  try {
    await auth.signOut({ scope: 'local' });
  } catch {
    // Signing out is best effort: the stored session is gone or will be replaced.
  }
}

/**
 * Turns the anonymous user into an email account: same user id, same rows.
 * Supabase emails a confirmation link; the user stays anonymous until it is
 * opened. No screen calls this yet.
 */
export async function linkEmail(auth: LinkEmailApi, email: string): Promise<LinkResult> {
  const address = email.trim();
  if (!/^\S+@\S+\.\S+$/.test(address)) return { ok: false, reason: 'That email does not look right' };
  try {
    const { data, error } = await auth.updateUser({ email: address });
    if (error || !data.user) return { ok: false, reason: error?.message ?? 'The account could not be updated' };
    return { ok: true, userId: data.user.id };
  } catch (e) {
    return { ok: false, reason: asFailure(e).message };
  }
}

/**
 * Sign in with Apple, from an identity token. A stub until Apple is set up:
 * no screen calls it. It needs
 * - the Apple provider turned on in the dashboard (Authentication > Sign In /
 *   Providers > Apple) with the app's bundle id as a client id, and "Allow
 *   manual linking" turned on;
 * - a development build with `expo-apple-authentication` to get the token (in
 *   Expo Go the token is issued to Expo's bundle id, which the project rejects);
 * - `nonce`: the raw value whose SHA-256 hash was sent to Apple, if one was.
 *
 * With a session (the anonymous user) the identity is linked to it, so the user
 * id and its rows stay. With none it signs in, and the sync engine restores that
 * account's data. An identity that already belongs to another account comes back
 * as `ok: false`; the caller can then sign out and call this again to switch.
 */
export async function linkApple(auth: LinkAppleApi, idToken: string, nonce?: string): Promise<LinkResult> {
  const credentials: IdTokenCredentials = { provider: 'apple', token: idToken, ...(nonce ? { nonce } : {}) };
  try {
    const current = await auth.getSession();
    const { data, error } = current.data.session
      ? await auth.linkIdentity(credentials)
      : await auth.signInWithIdToken(credentials);
    if (error || !data.session) return { ok: false, reason: error?.message ?? 'Apple sign-in returned no session' };
    return { ok: true, userId: data.session.user.id };
  } catch (e) {
    return { ok: false, reason: asFailure(e).message };
  }
}

function signedIn(session: AuthSession): SessionResult {
  const { id, is_anonymous: anonymous, email } = session.user;
  return { ok: true, userId: id, anonymous: anonymous === true, email: email || null };
}

function failed(error: AuthFailure, otherwise: 'local-only' | 'error'): SessionResult {
  if (isNetworkFailure(error)) return { ok: false, status: 'offline', reason: 'No connection' };
  if (isAnonymousDisabled(error)) {
    return { ok: false, status: 'local-only', reason: 'Anonymous sign-ins are disabled for this project' };
  }
  return { ok: false, status: otherwise, reason: error.message || 'Sign-in failed' };
}

function isAnonymousDisabled(error: AuthFailure): boolean {
  return error.code === 'anonymous_provider_disabled' || /anonymous sign-ins are disabled/i.test(error.message ?? '');
}

/** A request that never got an answer: fetch threw, or auth-js wrapped that (status 0). */
export function isNetworkFailure(error: { message?: string; status?: number; name?: string }): boolean {
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return true;
  return /network request failed|failed to fetch|fetch failed|load failed|networkerror|timed? ?out/i.test(error.message ?? '');
}

export function asFailure(e: unknown): AuthFailure {
  if (e && typeof e === 'object') {
    const { message, status, code, name } = e as Record<string, unknown>;
    return {
      message: typeof message === 'string' ? message : 'Unknown error',
      status: typeof status === 'number' ? status : undefined,
      code: typeof code === 'string' ? code : undefined,
      name: typeof name === 'string' ? name : undefined,
    };
  }
  return { message: typeof e === 'string' ? e : 'Unknown error' };
}
