/**
 * Per-user rate limits. The counting is done in Postgres (`ai_hit` in
 * supabase/migrations), so it holds across isolates; this file has the limits,
 * the reading of that function's answer, and a small in-memory limiter that
 * stands in when the database cannot be asked.
 */
import type { AiOp } from './schema.ts';

export type OpLimits = { perMinute: number; perDay: number };

/** Change these to tune. They are passed to `ai_hit` on every call, so no migration is needed. */
export const RATE_LIMITS: Record<AiOp, OpLimits> = {
  guessGoals: { perMinute: 20, perDay: 300 },
  writeFeedText: { perMinute: 30, perDay: 600 },
  generateTips: { perMinute: 10, perDay: 100 },
};

export type Decision = { allowed: true } | { allowed: false; scope: 'minute' | 'day'; retryAfter: number };

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Seconds until the current minute or (UTC) day is over. At least 1. */
export function secondsLeft(scope: 'minute' | 'day', now: number): number {
  const size = scope === 'minute' ? MINUTE : DAY;
  return Math.max(1, Math.ceil((size - (now % size)) / 1000));
}

/**
 * The rule, in one place: `used` is what the user has already spent in this
 * minute and this day, before the call being decided. The day is checked
 * first, so a user who is out for the day is not told to retry in a minute.
 */
export function decide(used: { minute: number; day: number }, limits: OpLimits, now: number): Decision {
  if (used.day >= limits.perDay) return { allowed: false, scope: 'day', retryAfter: secondsLeft('day', now) };
  if (used.minute >= limits.perMinute) return { allowed: false, scope: 'minute', retryAfter: secondsLeft('minute', now) };
  return { allowed: true };
}

/**
 * Reads what `ai_hit` returned: 0 when the call was counted and may go on, or
 * the seconds to wait when the user is over a limit. Anything else is not an
 * answer (null), and the caller treats it like a failed call.
 */
export function readHit(data: unknown): Decision | null {
  if (typeof data !== 'number' || !Number.isFinite(data) || data < 0) return null;
  if (data === 0) return { allowed: true };
  const retryAfter = Math.ceil(data);
  return { allowed: false, scope: retryAfter > 60 ? 'day' : 'minute', retryAfter };
}

export type MemoryLimiter = { hit(user: string, op: AiOp, limits: OpLimits, now: number): Decision; size(): number };

/**
 * The safety net: counts in this isolate only, so it is looser than the real
 * thing (each isolate has its own count, and a restart forgets). It is only
 * asked when `ai_hit` fails, so a database hiccup neither blocks every user
 * nor leaves the model open to a loop.
 */
export function createMemoryLimiter(maxKeys = 2000): MemoryLimiter {
  type Row = { minute: number; minuteCount: number; day: number; dayCount: number };
  const rows = new Map<string, Row>();
  return {
    size: () => rows.size,
    hit(user, op, limits, now) {
      const key = `${user}|${op}`;
      const minute = Math.floor(now / MINUTE);
      const day = Math.floor(now / DAY);
      let row = rows.get(key);
      if (!row || row.day !== day) row = { minute, minuteCount: 0, day, dayCount: 0 };
      if (row.minute !== minute) [row.minute, row.minuteCount] = [minute, 0];
      const decision = decide({ minute: row.minuteCount, day: row.dayCount }, limits, now);
      if (decision.allowed) {
        row.minuteCount += 1;
        row.dayCount += 1;
      }
      // Most recently used last, so the oldest users are the ones forgotten.
      rows.delete(key);
      rows.set(key, row);
      while (rows.size > maxKeys) rows.delete(rows.keys().next().value as string);
      return decision;
    },
  };
}
