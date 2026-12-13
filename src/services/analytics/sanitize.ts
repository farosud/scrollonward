/**
 * The last line of defence for the no-personal-data rule: what an adapter is
 * about to send or log goes through here first. The catalogue's types already
 * keep props flat; this also holds for a caller that got around the types.
 */
import type { FlatProps } from './events';

/** Longer than any id, slug or label the catalogue sends. Free text a person typed tends to be longer. */
export const MAX_PROP_LENGTH = 64;

const LOOKS_LIKE_URL = /^[a-z][a-z0-9+.-]*:\/\/|^www\./i;
const LOOKS_LIKE_EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;

/**
 * Keeps strings, finite numbers and booleans. Drops everything else: objects,
 * lists, null, functions, and any string that is too long or reads as a URL or
 * an email address.
 */
export function sanitizeProps(props: unknown): FlatProps {
  const out: FlatProps = {};
  if (!props || typeof props !== 'object' || Array.isArray(props)) return out;
  for (const [key, value] of Object.entries(props as Record<string, unknown>)) {
    if (typeof value === 'boolean') out[key] = value;
    else if (typeof value === 'number') {
      if (Number.isFinite(value)) out[key] = value;
    } else if (typeof value === 'string') {
      if (value.length <= MAX_PROP_LENGTH && !LOOKS_LIKE_URL.test(value) && !LOOKS_LIKE_EMAIL.test(value)) out[key] = value;
    }
  }
  return out;
}

/**
 * A screen name from a pathname, with nothing that could be an id:
 * "/" is "home", "/feed" is "feed", "/goal/8f3a91c2" is "goal/:id".
 */
export function screenName(pathname: string | null | undefined): string {
  const parts = (pathname ?? '')
    .split(/[?#]/)[0]
    .split('/')
    // Route groups, "(tabs)", are folders and not part of the address.
    .filter((p) => p && !/^\(.*\)$/.test(p))
    .map((p) => (/^[a-z][a-z-]{0,23}$/.test(p) ? p : ':id'));
  return parts.length ? parts.join('/') : 'home';
}
