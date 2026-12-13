import { defaults, type Persisted } from '@/src/state/schema';
import { sampleState, tile } from '@/src/testing/backendFixtures';

import {
  fromRows,
  fromServer,
  hashRow,
  localeFor,
  parseFeedEventKey,
  parseRowId,
  rowId,
  stableStringify,
  subscriptionFromRow,
  toRows,
  toUpsert,
  type LocalRow,
  type SubscriptionRow,
} from '../mapping';

const ctx = { userId: 'user-1', boardId: 'board-1', clientUpdatedAt: '2026-12-13T12:00:00.000Z' };

/** A state unlike the sample in every field, so a value that survives a round trip came from the rows. */
const other: Persisted = {
  ...defaults,
  phase: 'winback',
  name: 'Someone else',
  city: 'Lima',
  goalIds: ['cook'],
  board: [tile('cook')],
  subscription: { status: 'active', planId: 'monthly', startedAt: '2026-12-02T12:00:00.000Z', renewsAt: '2027-01-01T12:00:00.000Z' },
  less: { gone: true },
  didIt: { gone: true },
};

/** What Postgres hands back for an upserted row: its own timestamp format, jsonb keys in its own order. */
function asServer(row: LocalRow): Record<string, unknown> {
  const sent = toUpsert(row, ctx);
  const shuffled = JSON.parse(
    JSON.stringify(sent, (_key, value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(value).sort().reverse()) out[key] = (value as Record<string, unknown>)[key];
      return out;
    }),
  ) as Record<string, unknown>;
  const pg = (iso: unknown) => String(iso).replace('Z', '000+00:00');
  if (shuffled.created_at) shuffled.created_at = pg(shuffled.created_at);
  return { id: 'uuid', ...shuffled, client_updated_at: pg(shuffled.client_updated_at), updated_at: '2026-12-13T12:00:01.123456+00:00' };
}

describe('state to rows and back', () => {
  it('is lossless for every synced field', () => {
    const state = sampleState();
    const back = fromRows(toRows(state), other);
    expect(back).toEqual({ ...state, subscription: other.subscription });
  });

  it('is lossless through the server: timestamps and jsonb come back in another shape', () => {
    const state = sampleState();
    const rows = toRows(state);
    const pulled = rows.map((row) => fromServer(row.table, asServer(row)));
    expect(pulled.every((remote) => remote && !remote.deleted && remote.at === Date.parse(ctx.clientUpdatedAt))).toBe(true);
    // Same fingerprint: a row that came back unchanged is not an edit.
    expect(pulled.map((remote) => hashRow(remote!.row))).toEqual(rows.map(hashRow));
    expect(fromRows(pulled.map((remote) => remote!.row), other)).toEqual({ ...state, subscription: other.subscription });
  });

  it('is lossless for the defaults and for an empty board', () => {
    expect(fromRows(toRows(defaults), other)).toEqual({ ...defaults, subscription: other.subscription });
    const empty: Persisted = { ...sampleState(), goalIds: [], board: [], planItems: [], saved: [], less: {}, didIt: {}, city: '', ageRange: '' };
    expect(fromRows(toRows(empty), other)).toEqual({ ...empty, subscription: other.subscription });
  });

  it('keeps the subscription out of the rows: the app never writes it', () => {
    const state: Persisted = { ...sampleState(), subscription: { status: 'trial', planId: 'annual', startedAt: '2026-12-13T12:00:00.000Z', trialEndsAt: '2026-12-20T12:00:00.000Z' } };
    expect(JSON.stringify(toRows(state))).not.toMatch(/2026-12-20|trialEndsAt|subscription/);
  });
});

describe('profiles', () => {
  const profile = toRows(sampleState()).find((row) => row.table === 'profiles')!;

  it('puts the answers in columns, the rest in prefs and progress', () => {
    expect(profile.data).toMatchObject({
      name: 'Ana',
      city: 'Mendoza',
      locale: 'es',
      languages: ['Spanish', 'English'],
      age_range: '35 to 44',
      region: 'AR',
      areas: ['Travel', 'Mind'],
      win: 'Run 10 km without stopping',
      why: 'To have energy for my kids',
      progress: { phase: 'app', onboardingStep: 'trial' },
    });
    expect(Object.keys((profile.data as { prefs: object }).prefs).sort()).toEqual(
      ['avoid', 'didIt', 'feel', 'futureYouGoals', 'futureYouOn', 'futureYouReady', 'localCards', 'moreOf', 'notif', 'remDays', 'remTime', 'selectedPlan', 'selfieConsent', 'selfieShots', 'tastes'],
    );
  });

  it('reads the locale from the first language', () => {
    expect(localeFor(['Spanish'])).toBe('es');
    expect(localeFor(['Español', 'English'])).toBe('es');
    expect(localeFor(['English', 'Spanish'])).toBe('en');
    expect(localeFor(['Portuguese'])).toBe('en');
    expect(localeFor([])).toBe('en');
  });

  it('upserts on the user id, with the edit stamp and no user_id column', () => {
    expect(toUpsert(profile, ctx)).toMatchObject({ id: 'user-1', name: 'Ana', client_updated_at: ctx.clientUpdatedAt });
    expect(toUpsert(profile, ctx)).not.toHaveProperty('user_id');
    expect(toUpsert(profile, ctx)).not.toHaveProperty('deleted_at');
  });

  it('falls back to the base for values of the wrong type', () => {
    const junk = fromServer('profiles', { name: 7, city: null, languages: 'Spanish', region: 'MX', prefs: { remDays: 'two', feel: 3, didIt: [1], selectedPlan: 'free' }, progress: 'app', client_updated_at: 'never' })!;
    const state = fromRows([junk.row], defaults);
    expect(junk.at).toBe(0);
    expect(state).toMatchObject({ region: defaults.region, remDays: defaults.remDays, feel: defaults.feel, selectedPlan: defaults.selectedPlan, phase: defaults.phase, didIt: {} });
    expect(state.languages).toEqual([]);
  });
});

describe('board', () => {
  const rows = toRows(sampleState());

  it('makes one goal row per goal, in board order, with the tile kind as its source', () => {
    const goals = rows.filter((row) => row.table === 'goals').map((row) => row.data);
    expect(goals).toEqual([
      { client_id: 'tango', taxonomy_id: 'tango', custom_text: null, source: 'link', position: 0, meta: {} },
      { client_id: 'paris', taxonomy_id: 'paris', custom_text: null, source: 'photo', position: 1, meta: {} },
      { client_id: 'run', taxonomy_id: 'run', custom_text: null, source: 'voice', position: 2, meta: {} },
    ]);
  });

  it('calls a goal with no tile manual', () => {
    const goals = toRows({ ...sampleState(), board: [] }).filter((row) => row.table === 'goals');
    expect(goals.map((row) => (row.data as { source: string }).source)).toEqual(['manual', 'manual', 'manual']);
  });

  it('makes one pin per tile, tied to its goal, dated from the tile', () => {
    const pin = rows.find((row) => row.table === 'pins')!;
    expect(pin.key).toBe('b-tango-1765630000000');
    expect(pin.data).toEqual({
      client_id: 'b-tango-1765630000000',
      kind: 'link',
      goal_client_ids: ['tango'],
      title: 'tango',
      position: 0,
      created_at: '2025-12-13T12:46:40.000Z',
      meta: { goalId: 'tango', createdAt: 1_765_630_000_000, label: 'tango', image: 0 },
    });
    expect(toUpsert(pin, ctx)).toMatchObject({ user_id: 'user-1', board_id: 'board-1', deleted_at: null });
  });

  it('carries a drop id through', () => {
    const state = sampleState();
    const board = [{ ...state.board[0], dropId: 'drop-7' }, ...state.board.slice(1)];
    const back = fromRows(toRows({ ...state, board }), defaults);
    expect(back.board[0]).toEqual(board[0]);
  });

  it('orders goals and tiles by position, whatever order the rows arrive in', () => {
    const back = fromRows([...rows].reverse(), defaults);
    expect(back.goalIds).toEqual(['tango', 'paris', 'run']);
    expect(back.board.map((b) => b.goalId)).toEqual(['tango', 'paris', 'run']);
    expect(back.planItems.map((p) => p.id)).toEqual(['p0', 'lesson:run:3']);
  });

  it('leaves out what this build has no tile for: a typed goal, a pin with no goal', () => {
    const typed = fromServer('goals', { client_id: 'custom-1', taxonomy_id: null, custom_text: 'Learn the bandoneon', source: 'text', position: 0, meta: {} })!;
    const mood = fromServer('pins', { client_id: 'mood-1', kind: 'photo', goal_client_ids: [], meta: {}, created_at: '2026-01-01T00:00:00+00:00' })!;
    const back = fromRows([typed.row, mood.row], defaults);
    expect(back.goalIds).toEqual([]);
    expect(back.board).toEqual([]);
  });
});

describe('plan items', () => {
  it('keeps the id, the goal, done and the order', () => {
    const items = toRows(sampleState()).filter((row) => row.table === 'plan_items');
    expect(items.map((row) => row.data)).toEqual([
      { client_id: 'p0', title: 'Book a beginner class, Thu 20:00', goal_ref: 'tango', done: true, position: 0 },
      { client_id: 'lesson:run:3', title: 'Watch: your first 5 km', goal_ref: 'run', done: false, position: 1 },
    ]);
  });
});

describe('feed events', () => {
  const state = sampleState();
  const events = toRows(state).filter((row) => row.table === 'feed_events');

  it('makes a saved event with the item in the payload and a hidden event per "less" card', () => {
    expect(events.map((row) => row.key)).toEqual(['saved:tidbit:paris:9', 'saved:lesson:tango:1', 'hidden:event:tango:4', 'hidden:tip:paris:2']);
    expect(events[0].data).toEqual({
      card_id: 'tidbit:paris:9',
      event: 'saved',
      goal_ref: 'paris',
      card_type: 'tidbit',
      payload: { item: state.saved[0], order: 1 },
    });
    expect(events[2].data).toEqual({ card_id: 'event:tango:4', event: 'hidden', goal_ref: null, card_type: null, payload: {} });
  });

  it('keeps the newest save first, and a new save leaves the older rows as they were', () => {
    const more: Persisted = { ...state, saved: [{ id: 'event:run:2', title: 'Park run', goal: 'run', img: 1, type: 'event' }, ...state.saved] };
    const after = toRows(more).filter((row) => row.table === 'feed_events');
    expect(fromRows(after.reverse(), defaults).saved.map((s) => s.id)).toEqual(['event:run:2', 'tidbit:paris:9', 'lesson:tango:1']);
    for (const before of events) {
      const same = after.find((row) => row.key === before.key)!;
      expect(hashRow(same)).toBe(hashRow(before));
    }
  });

  it('skips a "less" entry that is off, and events this build does not keep', () => {
    expect(toRows({ ...state, less: { a: false, b: true } }).filter((row) => row.key.startsWith('hidden:')).map((row) => row.key)).toEqual(['hidden:b']);
    expect(fromServer('feed_events', { card_id: 'x', event: 'seen', payload: {} })).toBeNull();
  });

  it('reads a tombstone', () => {
    const gone = fromServer('feed_events', { ...asServer(events[0]), deleted_at: '2026-12-13T12:05:00+00:00' })!;
    expect(gone.deleted).toBe(true);
    expect(gone.row.key).toBe('saved:tidbit:paris:9');
  });

  it('splits keys at the first colon only: card ids have colons too', () => {
    const id = rowId('feed_events', 'saved:tidbit:paris:9');
    expect(parseRowId(id)).toEqual({ table: 'feed_events', key: 'saved:tidbit:paris:9' });
    expect(parseFeedEventKey('saved:tidbit:paris:9')).toEqual({ event: 'saved', cardId: 'tidbit:paris:9' });
  });
});

describe('fingerprints', () => {
  it('reads the same whatever the key order, and differs when a value does', () => {
    expect(stableStringify({ b: 1, a: { d: [1, { f: 1, e: 2 }], c: null } })).toBe(stableStringify({ a: { c: null, d: [1, { e: 2, f: 1 }] }, b: 1 }));
    expect(stableStringify({ a: 1, b: undefined })).toBe('{"a":1}');
    const [first] = toRows(sampleState());
    const [edited] = toRows({ ...sampleState(), name: 'Anna' });
    expect(hashRow(first)).not.toBe(hashRow(edited));
    expect(hashRow(first)).toBe(hashRow(toRows(sampleState())[0]));
  });
});

describe('subscription row', () => {
  const row: SubscriptionRow = {
    user_id: 'user-1',
    status: 'trial',
    plan_id: 'annual',
    store: 'app_store',
    product_id: 'so_annual',
    entitlement: 'plus',
    revenuecat_app_user_id: 'user-1',
    started_at: '2026-12-13T12:00:00+00:00',
    trial_ends_at: '2026-12-20T12:00:00+00:00',
    renews_at: null,
    expired_at: null,
    created_at: '2026-12-13T12:00:00+00:00',
    updated_at: '2026-12-13T12:00:00+00:00',
  };

  it('reads as the domain subscription state', () => {
    expect(subscriptionFromRow(row)).toEqual({ status: 'trial', planId: 'annual', startedAt: row.started_at, trialEndsAt: row.trial_ends_at });
    expect(subscriptionFromRow({ ...row, status: 'active', renews_at: '2027-12-13T12:00:00+00:00' })).toMatchObject({ status: 'active', renewsAt: '2027-12-13T12:00:00+00:00' });
    expect(subscriptionFromRow({ ...row, status: 'expired', expired_at: '2027-01-01T00:00:00+00:00' })).toMatchObject({ status: 'expired', planId: 'annual' });
  });

  it('is "none" with no row, no plan or a missing date', () => {
    expect(subscriptionFromRow(null)).toEqual({ status: 'none' });
    expect(subscriptionFromRow({ ...row, plan_id: null })).toEqual({ status: 'none' });
    expect(subscriptionFromRow({ ...row, trial_ends_at: null })).toEqual({ status: 'none' });
  });
});
