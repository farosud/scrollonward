import { PLUS_FEATURES, canUse, needsPlus, type Feature } from '../access';
import type { SubscriptionState } from '../subscription';

const NOW = Date.parse('2026-12-13T12:00:00.000Z');
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

const none: SubscriptionState = { status: 'none' };
const trial: SubscriptionState = { status: 'trial', planId: 'annual', startedAt: iso(NOW - DAY), trialEndsAt: iso(NOW + 6 * DAY) };
const active: SubscriptionState = { status: 'active', planId: 'monthly', startedAt: iso(NOW - 5 * DAY), renewsAt: iso(NOW + 25 * DAY) };
const expired: SubscriptionState = { status: 'expired', planId: 'annual', expiredAt: iso(NOW - DAY) };

const FREE: Feature[] = ['board', 'drops', 'suggestions', 'explore', 'profile'];

describe('canUse', () => {
  it('names the two things that need Plus', () => {
    expect([...PLUS_FEATURES]).toEqual(['feed', 'plan']);
    expect(needsPlus('feed')).toBe(true);
    expect(needsPlus('plan')).toBe(true);
    for (const feature of FREE) expect(needsPlus(feature)).toBe(false);
  });

  it.each(FREE)('keeps %s free, whatever the subscription', (feature) => {
    for (const state of [none, trial, active, expired]) expect(canUse(feature, state, NOW)).toBe(true);
  });

  it.each(['feed', 'plan'] as const)('opens %s during a trial and on an active plan only', (feature) => {
    expect(canUse(feature, none, NOW)).toBe(false);
    expect(canUse(feature, expired, NOW)).toBe(false);
    expect(canUse(feature, trial, NOW)).toBe(true);
    expect(canUse(feature, active, NOW)).toBe(true);
  });

  it('counts a trial that ran out overnight as the paid plan it rolled into', () => {
    expect(canUse('feed', trial, NOW + 30 * DAY)).toBe(true);
    expect(canUse('plan', active, NOW + 400 * DAY)).toBe(true);
  });

  it('reads the clock when it is given none', () => {
    expect(canUse('feed', none)).toBe(false);
    expect(canUse('explore', none)).toBe(true);
  });
});
