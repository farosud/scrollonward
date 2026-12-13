import { createFakeSupabase } from '@/src/testing/fakeSupabase';

import { ensureSession, isNetworkFailure, linkApple, linkEmail, signOutLocal, type SessionApi } from '../auth';

describe('ensureSession', () => {
  it('signs in anonymously when there is no session, and reuses it after', async () => {
    const { auth } = createFakeSupabase().connect();
    expect(await ensureSession(auth)).toEqual({ ok: true, userId: 'user-1', anonymous: true, email: null });
    expect(await ensureSession(auth)).toEqual({ ok: true, userId: 'user-1', anonymous: true, email: null });
    expect(auth.signIns).toBe(1);
  });

  it('is local-only, with the reason, when anonymous sign-ins are disabled (HTTP 422)', async () => {
    const { auth } = createFakeSupabase({ anonymousSignIns: false }).connect();
    const result = await ensureSession(auth);
    expect(result).toEqual({ ok: false, status: 'local-only', reason: 'Anonymous sign-ins are disabled for this project' });
  });

  it('knows the disabled answer by its message too', async () => {
    const auth: SessionApi = {
      getSession: async () => ({ data: { session: null }, error: null }),
      signInAnonymously: async () => ({ data: { session: null }, error: { message: 'Anonymous sign-ins are disabled', status: 422 } }),
    };
    expect(await ensureSession(auth)).toMatchObject({ ok: false, status: 'local-only' });
  });

  it('is local-only for any other refusal: rate limit, captcha', async () => {
    const auth: SessionApi = {
      getSession: async () => ({ data: { session: null }, error: null }),
      signInAnonymously: async () => ({ data: { session: null }, error: { message: 'Request rate limit reached', status: 429 } }),
    };
    expect(await ensureSession(auth)).toEqual({ ok: false, status: 'local-only', reason: 'Request rate limit reached' });
  });

  it('is offline when the request never got an answer', async () => {
    const server = createFakeSupabase();
    server.offline = true;
    expect(await ensureSession(server.connect().auth)).toEqual({ ok: false, status: 'offline', reason: 'No connection' });
  });

  it('does not replace a stored session it could not refresh with a new anonymous user', async () => {
    const signInAnonymously = jest.fn();
    const offline: SessionApi = {
      getSession: async () => ({ data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'Network request failed', status: 0 } }),
      signInAnonymously,
    };
    expect(await ensureSession(offline)).toMatchObject({ ok: false, status: 'offline' });
    const broken: SessionApi = { ...offline, getSession: async () => ({ data: { session: null }, error: { message: 'Invalid Refresh Token', status: 400 } }) };
    expect(await ensureSession(broken)).toEqual({ ok: false, status: 'error', reason: 'Invalid Refresh Token' });
    expect(signInAnonymously).not.toHaveBeenCalled();
  });

  it('never throws, whatever the client does', async () => {
    const thrower: SessionApi = {
      getSession: async () => {
        throw new TypeError('Network request failed');
      },
      signInAnonymously: async () => {
        throw new Error('boom');
      },
    };
    await expect(ensureSession(thrower)).resolves.toEqual({ ok: false, status: 'offline', reason: 'No connection' });
    const odd: SessionApi = { ...thrower, getSession: async () => ({ data: { session: null }, error: null }) };
    await expect(ensureSession(odd)).resolves.toEqual({ ok: false, status: 'error', reason: 'boom' });
  });

  it('tells a dropped connection from an answer', () => {
    expect(isNetworkFailure({ message: 'TypeError: Network request failed' })).toBe(true);
    expect(isNetworkFailure({ message: 'TypeError: Failed to fetch' })).toBe(true);
    expect(isNetworkFailure({ message: 'TypeError: fetch failed' })).toBe(true);
    expect(isNetworkFailure({ message: '', status: 0 })).toBe(true);
    expect(isNetworkFailure({ message: 'permission denied for table goals' })).toBe(false);
    expect(isNetworkFailure({ message: 'Anonymous sign-ins are disabled', status: 422 })).toBe(false);
  });
});

describe('a real account later', () => {
  it('links an email to the anonymous user: same user id', async () => {
    const { auth } = createFakeSupabase().connect();
    await ensureSession(auth);
    expect(await linkEmail(auth, '  ana@example.com ')).toEqual({ ok: true, userId: 'user-1' });
    expect(await ensureSession(auth)).toEqual({ ok: true, userId: 'user-1', anonymous: false, email: 'ana@example.com' });
  });

  it('refuses a bad email without a request, and reports a failure without throwing', async () => {
    const updateUser = jest.fn(async () => {
      throw new Error('down');
    });
    expect(await linkEmail({ updateUser }, 'not-an-email')).toEqual({ ok: false, reason: 'That email does not look right' });
    expect(updateUser).not.toHaveBeenCalled();
    expect(await linkEmail({ updateUser }, 'ana@example.com')).toEqual({ ok: false, reason: 'down' });
    const { auth } = createFakeSupabase().connect();
    expect(await linkEmail(auth, 'ana@example.com')).toEqual({ ok: false, reason: 'Auth session missing!' });
  });

  it('links Apple to the current user, or signs in with it when there is none', async () => {
    const { auth } = createFakeSupabase().connect();
    await ensureSession(auth);
    const linkIdentity = jest.spyOn(auth, 'linkIdentity');
    const signInWithIdToken = jest.spyOn(auth, 'signInWithIdToken');

    expect(await linkApple(auth, 'token-1', 'nonce-1')).toEqual({ ok: true, userId: 'user-1' });
    expect(linkIdentity).toHaveBeenCalledWith({ provider: 'apple', token: 'token-1', nonce: 'nonce-1' });
    expect(signInWithIdToken).not.toHaveBeenCalled();

    await signOutLocal(auth);
    expect(await linkApple(auth, 'token-2')).toEqual({ ok: true, userId: 'apple-token-2' });
    expect(signInWithIdToken).toHaveBeenCalledWith({ provider: 'apple', token: 'token-2' });
  });

  it('signs out without throwing', async () => {
    await expect(
      signOutLocal({
        signOut: async () => {
          throw new Error('offline');
        },
      }),
    ).resolves.toBeUndefined();
  });
});
