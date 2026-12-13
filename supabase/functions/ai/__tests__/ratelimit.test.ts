import { RATE_LIMITS, createMemoryLimiter, decide, readHit, secondsLeft } from '../ratelimit';

// 2026-12-13 15:00:20 UTC: 40 seconds left in the minute, nine hours less 20 seconds in the day.
const NOW = Date.UTC(2026, 11, 13, 15, 0, 20);
const LIMITS = { perMinute: 3, perDay: 5 };

describe('limits', () => {
  it('are set per op, per minute and per day', () => {
    expect(RATE_LIMITS).toEqual({
      guessGoals: { perMinute: 20, perDay: 300 },
      writeFeedText: { perMinute: 30, perDay: 600 },
      generateTips: { perMinute: 10, perDay: 100 },
    });
  });
});

describe('decide', () => {
  it('allows a call under both limits', () => {
    expect(decide({ minute: 0, day: 0 }, LIMITS, NOW)).toEqual({ allowed: true });
    expect(decide({ minute: 2, day: 4 }, LIMITS, NOW)).toEqual({ allowed: true });
  });

  it('refuses at the minute limit, until the minute is over', () => {
    expect(decide({ minute: 3, day: 3 }, LIMITS, NOW)).toEqual({ allowed: false, scope: 'minute', retryAfter: 40 });
  });

  it('refuses at the day limit, until the day is over, even when the minute is fine', () => {
    expect(decide({ minute: 0, day: 5 }, LIMITS, NOW)).toEqual({ allowed: false, scope: 'day', retryAfter: 9 * 3600 - 20 });
    // Out for the day wins over out for the minute: "retry in 40 seconds" would be a lie.
    expect(decide({ minute: 3, day: 5 }, LIMITS, NOW)).toMatchObject({ scope: 'day' });
  });

  it('never says to retry in zero seconds', () => {
    expect(secondsLeft('minute', Date.UTC(2026, 11, 13, 15, 0, 59, 999))).toBe(1);
    expect(secondsLeft('minute', Date.UTC(2026, 11, 13, 15, 1, 0, 0))).toBe(60);
    expect(secondsLeft('day', Date.UTC(2026, 11, 13, 23, 59, 59, 500))).toBe(1);
  });
});

describe('readHit', () => {
  it('reads what ai_hit returns: 0 to go on, seconds to wait otherwise', () => {
    expect(readHit(0)).toEqual({ allowed: true });
    expect(readHit(40)).toEqual({ allowed: false, scope: 'minute', retryAfter: 40 });
    expect(readHit(3600)).toEqual({ allowed: false, scope: 'day', retryAfter: 3600 });
    expect(readHit(0.2)).toEqual({ allowed: false, scope: 'minute', retryAfter: 1 });
  });

  it('does not take anything else for an answer', () => {
    for (const data of [null, undefined, true, '0', -1, NaN, {}, [0]]) expect(readHit(data)).toBeNull();
  });
});

describe('the in-memory limiter', () => {
  it('counts per user and op, and resets with the minute', () => {
    const memory = createMemoryLimiter();
    for (let i = 0; i < 3; i++) expect(memory.hit('u1', 'guessGoals', LIMITS, NOW).allowed).toBe(true);
    expect(memory.hit('u1', 'guessGoals', LIMITS, NOW)).toEqual({ allowed: false, scope: 'minute', retryAfter: 40 });
    // Another op and another user have their own count.
    expect(memory.hit('u1', 'generateTips', LIMITS, NOW).allowed).toBe(true);
    expect(memory.hit('u2', 'guessGoals', LIMITS, NOW).allowed).toBe(true);
    // A refused call is not counted, and the next minute starts fresh.
    expect(memory.hit('u1', 'guessGoals', LIMITS, NOW + 60_000).allowed).toBe(true);
  });

  it('holds the day limit across minutes, and resets with the day', () => {
    const memory = createMemoryLimiter();
    let allowed = 0;
    for (let minute = 0; minute < 10; minute++) if (memory.hit('u1', 'guessGoals', LIMITS, NOW + minute * 60_000).allowed) allowed++;
    expect(allowed).toBe(5);
    expect(memory.hit('u1', 'guessGoals', LIMITS, NOW + 11 * 60_000)).toMatchObject({ allowed: false, scope: 'day' });
    expect(memory.hit('u1', 'guessGoals', LIMITS, NOW + 86_400_000).allowed).toBe(true);
  });

  it('forgets the oldest users instead of growing forever', () => {
    const memory = createMemoryLimiter(3);
    for (const user of ['a', 'b', 'c', 'd', 'e']) memory.hit(user, 'guessGoals', LIMITS, NOW);
    expect(memory.size()).toBe(3);
  });
});
