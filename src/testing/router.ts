/**
 * A stand-in for expo-router in tests that render real screens. The screens
 * get a router that records where it was sent, and the test sets what the
 * route hooks answer.
 *
 * In the test file (the factory is hoisted, so it cannot use imports):
 *   jest.mock('expo-router', () => jest.requireActual('@/src/testing/router').routerMock());
 * and then read `fakeRouter.calls`, or set `fakeRouter.params` before rendering.
 */
import { useEffect } from 'react';

export type RouterCall = { method: 'push' | 'replace' | 'navigate' | 'back' | 'redirect'; href?: unknown };

export const fakeRouter = {
  calls: [] as RouterCall[],
  /** What `router.canGoBack()` answers. */
  canGoBack: true,
  /** What `useIsFocused()` answers. */
  focused: true,
  /** What `usePathname()` answers. */
  pathname: '/',
  /** What `useLocalSearchParams()` answers. */
  params: {} as Record<string, string>,
  /** The hrefs the router was sent to, for one method. */
  sent(method: RouterCall['method']): unknown[] {
    return fakeRouter.calls.filter((c) => c.method === method).map((c) => c.href);
  },
  reset() {
    fakeRouter.calls.length = 0;
    fakeRouter.canGoBack = true;
    fakeRouter.focused = true;
    fakeRouter.pathname = '/';
    fakeRouter.params = {};
  },
};

const router = {
  push: (href: unknown) => void fakeRouter.calls.push({ method: 'push', href }),
  replace: (href: unknown) => void fakeRouter.calls.push({ method: 'replace', href }),
  navigate: (href: unknown) => void fakeRouter.calls.push({ method: 'navigate', href }),
  back: () => void fakeRouter.calls.push({ method: 'back' }),
  canGoBack: () => fakeRouter.canGoBack,
};

/** `<Redirect>` draws nothing and notes where it would have gone. */
function Redirect({ href }: { href: unknown }) {
  useEffect(() => {
    fakeRouter.calls.push({ method: 'redirect', href });
  }, [href]);
  return null;
}

/** The module `jest.mock('expo-router', ...)` returns. */
export function routerMock() {
  return {
    useRouter: () => router,
    useIsFocused: () => fakeRouter.focused,
    usePathname: () => fakeRouter.pathname,
    useLocalSearchParams: () => fakeRouter.params,
    Redirect,
  };
}
