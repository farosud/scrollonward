/**
 * The request the app sends and the checks on it. Plain TypeScript, no Deno
 * globals: the app imports `validateRequest` too, so a bad request never leaves
 * the phone, and the function checks it again (it trusts nothing).
 *
 * The photos are NOT in the request. They are files the app uploaded to the
 * private `selfies` bucket under its own user id, and the request names them.
 * The function runs with the service role, so it must only ever read paths
 * inside the caller's own folder: `photoPathOk` is that guard.
 */
export const LIMITS = {
  /** The request is a few paths and labels. */
  bodyBytes: 4096,
  minPhotos: 2,
  maxPhotos: 4,
  maxGoals: 4,
  goalTitle: 40,
  /** One uploaded photo, in bytes. */
  photoBytes: 6_000_000,
  maxAttempt: 20,
} as const;

export const BUCKET = 'selfies';

export type SelfieGoal = { id: string; title: string };
export type SelfieRequest = { photos: string[]; goals: SelfieGoal[]; attempt: number };

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
/** Letters (Latin, with accents), digits, spaces and a little punctuation. A label, never an instruction. */
const TITLE = /^[A-Za-z\u00C0-\u024F0-9][A-Za-z\u00C0-\u024F0-9 '\u2019&,.-]*$/;

/** `<user id>/photos/<file>`: the caller's own folder, one level, no way out of it. */
export function photoPathOk(path: string, userId: string): boolean {
  if (!userId || /[/\\]/.test(userId)) return false;
  const prefix = `${userId}/photos/`;
  if (!path.startsWith(prefix)) return false;
  const file = path.slice(prefix.length);
  return FILE.test(file) && !file.includes('..');
}

export function validateRequest(body: unknown, userId: string): Checked<SelfieRequest> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'body must be an object' };
  const b = body as Record<string, unknown>;

  if (!Array.isArray(b.photos)) return { ok: false, error: 'photos must be a list' };
  if (b.photos.length < LIMITS.minPhotos || b.photos.length > LIMITS.maxPhotos) return { ok: false, error: `photos must have ${LIMITS.minPhotos} to ${LIMITS.maxPhotos} entries` };
  const photos: string[] = [];
  for (const p of b.photos) {
    if (typeof p !== 'string' || !photoPathOk(p, userId)) return { ok: false, error: 'a photo path is not in your folder' };
    if (photos.includes(p)) return { ok: false, error: 'photos must be different' };
    photos.push(p);
  }

  if (!Array.isArray(b.goals)) return { ok: false, error: 'goals must be a list' };
  if (b.goals.length < 1 || b.goals.length > LIMITS.maxGoals) return { ok: false, error: `goals must have 1 to ${LIMITS.maxGoals} entries` };
  const goals: SelfieGoal[] = [];
  for (const g of b.goals) {
    if (!g || typeof g !== 'object') return { ok: false, error: 'a goal must be an object' };
    const { id, title } = g as Record<string, unknown>;
    if (typeof id !== 'string' || !SLUG.test(id)) return { ok: false, error: 'a goal id must be a slug' };
    if (typeof title !== 'string') return { ok: false, error: 'a goal title must be text' };
    const clean = title.trim().replace(/\s+/g, ' ');
    if (clean.length < 1 || clean.length > LIMITS.goalTitle || !TITLE.test(clean)) return { ok: false, error: 'a goal title is not plain text' };
    if (goals.some((x) => x.id === id)) return { ok: false, error: 'goals must be different' };
    goals.push({ id, title: clean });
  }

  let attempt = 1;
  if (b.attempt !== undefined) {
    if (typeof b.attempt !== 'number' || !Number.isInteger(b.attempt) || b.attempt < 1 || b.attempt > LIMITS.maxAttempt) return { ok: false, error: 'attempt must be a whole number from 1 to 20' };
    attempt = b.attempt;
  }
  return { ok: true, value: { photos, goals, attempt } };
}

export type SelfieResultRow = { goalId: string; path: string; url: string };
export type SelfieResponse = { results: SelfieResultRow[]; generatedAt: string };

/** For the app: is this the answer the function gives? */
export function validateResponse(value: unknown): Checked<SelfieResponse> {
  if (!value || typeof value !== 'object') return { ok: false, error: 'not an object' };
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.results) || v.results.length < 1 || v.results.length > LIMITS.maxGoals) return { ok: false, error: 'results' };
  const results: SelfieResultRow[] = [];
  for (const r of v.results) {
    const row = r as Record<string, unknown> | null;
    if (!row || typeof row.goalId !== 'string' || !SLUG.test(row.goalId)) return { ok: false, error: 'goalId' };
    if (typeof row.path !== 'string' || row.path.length > 200) return { ok: false, error: 'path' };
    if (typeof row.url !== 'string' || !/^https:\/\//.test(row.url) || row.url.length > 2000) return { ok: false, error: 'url' };
    results.push({ goalId: row.goalId, path: row.path, url: row.url });
  }
  if (typeof v.generatedAt !== 'string' || Number.isNaN(Date.parse(v.generatedAt))) return { ok: false, error: 'generatedAt' };
  return { ok: true, value: { results, generatedAt: v.generatedAt } };
}

/** Where a photo or a result of this user lives. */
export const photoPrefix = (userId: string) => `${userId}/photos/`;
