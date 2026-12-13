/**
 * Per-user limits, counted in IMAGES (one future-you set of four is cost 4):
 * images are what the provider bills for. The counting is done in Postgres
 * (`selfie_hit` in supabase/migrations), so it holds across isolates; this file
 * has the limits, the reading of that function's answer, and a small in-memory
 * limiter that stands in when the database cannot be asked.
 */
export type Limits = { perHour: number; perDay: number };

/** Change these to tune. They are passed to `selfie_hit` on every call, so no migration is needed. */
export const RATE_LIMITS: Limits = { perHour: 8, perDay: 24 };

export type Decision = { allowed: true } | { allowed: false; scope: 'hour' | 'day'; retryAfter: number };

const HOUR = 3_600_000;
const DAY = 86_400_000;

export function secondsLeft(scope: 'hour' | 'day', now: number): number {
  const size = scope === 'hour' ? HOUR : DAY;
  return Math.max(1, Math.ceil((size - (now % size)) / 1000));
}

/** `used` is what the user has already spent this hour and this day, before the call being decided. The day is checked first. */
export function decide(used: { hour: number; day: number }, cost: number, limits: Limits, now: number): Decision {
  if (used.day + cost > limits.perDay) return { allowed: false, scope: 'day', retryAfter: secondsLeft('day', now) };
  if (used.hour + cost > limits.perHour) return { allowed: false, scope: 'hour', retryAfter: secondsLeft('hour', now) };
  return { allowed: true };
}

/** 0 = counted and may go on; seconds to wait = over a limit. Anything else is not an answer (null). */
export function readHit(data: unknown): Decision | null {
  if (typeof data !== 'number' || !Number.isFinite(data) || data < 0) return null;
  if (data === 0) return { allowed: true };
  const retryAfter = Math.ceil(data);
  return { allowed: false, scope: retryAfter > 3600 ? 'day' : 'hour', retryAfter };
}

export type MemoryLimiter = { hit(user: string, cost: number, limits: Limits, now: number): Decision; size(): number };

/** The safety net, used only when `selfie_hit` fails: counts in this isolate alone, so it is looser than the real thing. */
export function createMemoryLimiter(maxKeys = 2000): MemoryLimiter {
  type Row = { hour: number; hourCount: number; day: number; dayCount: number };
  const rows = new Map<string, Row>();
  return {
    size: () => rows.size,
    hit(user, cost, limits, now) {
      const hour = Math.floor(now / HOUR);
      const day = Math.floor(now / DAY);
      let row = rows.get(user);
      if (!row || row.day !== day) row = { hour, hourCount: 0, day, dayCount: 0 };
      if (row.hour !== hour) [row.hour, row.hourCount] = [hour, 0];
      const decision = decide({ hour: row.hourCount, day: row.dayCount }, cost, limits, now);
      if (decision.allowed) {
        row.hourCount += cost;
        row.dayCount += cost;
      }
      rows.delete(user);
      rows.set(user, row);
      while (rows.size > maxKeys) rows.delete(rows.keys().next().value as string);
      return decision;
    },
  };
}
