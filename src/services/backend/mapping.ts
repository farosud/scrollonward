/**
 * Stored state <-> database rows. Pure: no IO, no clock, no React.
 *
 * The state is cut into rows, each with the table it lives in, a key that is
 * stable on this device and on the server, and `data`: the columns the client
 * owns. The sync engine compares, stamps and sends rows; this file only knows
 * what goes in which column and how to put a state back together from rows.
 *
 *   profiles     one row, key "me"
 *   goals        one per `goalIds` entry, key = goal id
 *   pins         one per board tile, key = tile id
 *   plan_items   one per plan item, key = item id
 *   feed_events  "saved:<card id>" and "hidden:<card id>"
 *
 * The board row itself (client id "main") carries nothing from the state: the
 * engine makes it once and uses its id as `board_id`.
 */
import type { SubscriptionState } from '@/src/domain/subscription';
import type { Persisted } from '@/src/state/schema';
import type { BoardItem, PlanItem, SavedItem } from '@/src/types';

import type { Database, Json } from './database.types';

type Tables = Database['public']['Tables'];

export type SyncTable = 'profiles' | 'goals' | 'pins' | 'plan_items' | 'feed_events';
/** Tables in the order they are pulled and pushed. */
export const SYNC_TABLES: readonly SyncTable[] = ['profiles', 'goals', 'pins', 'plan_items', 'feed_events'];

export const BOARD_CLIENT_ID = 'main';
export const PROFILE_KEY = 'me';

type JsonObject = { [key: string]: Json | undefined };

export type ProfileData = Required<
  Pick<Tables['profiles']['Insert'], 'name' | 'city' | 'locale' | 'languages' | 'age_range' | 'region' | 'areas' | 'win' | 'why' | 'prefs' | 'progress'>
>;
export type GoalData = Required<Pick<Tables['goals']['Insert'], 'client_id' | 'taxonomy_id' | 'custom_text' | 'source' | 'position' | 'meta'>>;
export type PinData = Required<Pick<Tables['pins']['Insert'], 'client_id' | 'kind' | 'goal_client_ids' | 'title' | 'position' | 'created_at' | 'meta'>>;
export type PlanItemData = Required<Pick<Tables['plan_items']['Insert'], 'client_id' | 'title' | 'goal_ref' | 'done' | 'position'>>;
export type FeedEventData = Required<Pick<Tables['feed_events']['Insert'], 'card_id' | 'event' | 'goal_ref' | 'card_type' | 'payload'>>;

export type LocalRow =
  | { table: 'profiles'; key: string; data: ProfileData }
  | { table: 'goals'; key: string; data: GoalData }
  | { table: 'pins'; key: string; data: PinData }
  | { table: 'plan_items'; key: string; data: PlanItemData }
  | { table: 'feed_events'; key: string; data: FeedEventData };

/** A row as the server holds it, reduced to what sync compares. */
export type RemoteRow = {
  row: LocalRow;
  /** The device clock at the edit, in ms. */
  at: number;
  deleted: boolean;
};

/** The id rows are tracked by: table and key. */
export function rowId(table: SyncTable, key: string): string {
  return `${table}:${key}`;
}

export function parseRowId(id: string): { table: SyncTable; key: string } {
  const cut = id.indexOf(':');
  return { table: id.slice(0, cut) as SyncTable, key: id.slice(cut + 1) };
}

export function feedEventKey(event: string, cardId: string): string {
  return `${event}:${cardId}`;
}

export function parseFeedEventKey(key: string): { event: string; cardId: string } {
  const cut = key.indexOf(':');
  return { event: key.slice(0, cut), cardId: key.slice(cut + 1) };
}

/** Languages are stored by their English name; the feed only has English and Spanish content. */
export function localeFor(languages: readonly string[]): 'en' | 'es' {
  const first = (languages[0] ?? '').trim().toLowerCase();
  return first === 'spanish' || first === 'español' || first === 'espanol' ? 'es' : 'en';
}

// ---------------------------------------------------------------------------
// State -> rows

export function profileData(state: Persisted): ProfileData {
  return {
    name: state.name,
    city: state.city,
    locale: localeFor(state.languages),
    languages: [...state.languages],
    age_range: state.ageRange,
    region: state.region,
    areas: [...state.areas],
    win: state.win,
    why: state.why,
    prefs: {
      localCards: state.localCards,
      selfieShots: state.selfieShots,
      selfieConsent: state.selfieConsent,
      futureYouOn: state.futureYouOn,
      futureYouReady: state.futureYouReady,
      futureYouGoals: [...state.futureYouGoals],
      feel: state.feel,
      moreOf: [...state.moreOf],
      tastes: [...state.tastes],
      avoid: [...state.avoid],
      remTime: state.remTime,
      remDays: state.remDays,
      notif: state.notif,
      selectedPlan: state.selectedPlan,
      didIt: { ...state.didIt },
    },
    progress: { phase: state.phase, onboardingStep: state.onboardingStep },
  };
}

/** Every row the state holds, in table order. */
export function toRows(state: Persisted): LocalRow[] {
  const rows: LocalRow[] = [{ table: 'profiles', key: PROFILE_KEY, data: profileData(state) }];
  state.goalIds.forEach((goalId, position) => {
    const tile = state.board.find((b) => b.goalId === goalId);
    rows.push({
      table: 'goals',
      key: goalId,
      // custom_text is for chips the user types themselves: none yet.
      data: { client_id: goalId, taxonomy_id: goalId, custom_text: null, source: tile?.kind ?? 'manual', position, meta: {} },
    });
  });
  state.board.forEach((item, position) => {
    const dropId = (item as { dropId?: unknown }).dropId;
    rows.push({
      table: 'pins',
      key: item.id,
      data: {
        client_id: item.id,
        kind: item.kind,
        goal_client_ids: [item.goalId],
        title: item.label,
        position,
        created_at: isoOf(item.createdAt),
        // What the columns do not hold, so a pulled pin rebuilds the same tile.
        meta: {
          ...(typeof dropId === 'string' ? { dropId } : {}),
          goalId: item.goalId,
          createdAt: item.createdAt,
          label: item.label,
          image: item.image,
        },
      },
    });
  });
  state.planItems.forEach((item, position) => {
    rows.push({
      table: 'plan_items',
      key: item.id,
      data: { client_id: item.id, title: item.title, goal_ref: item.goal, done: item.done, position },
    });
  });
  state.saved.forEach((item, index) => {
    rows.push({
      table: 'feed_events',
      key: feedEventKey('saved', item.id),
      data: {
        card_id: item.id,
        event: 'saved',
        goal_ref: item.goal,
        card_type: item.type,
        // The newest save is first in the list. Counting from the end means a new save leaves the others' order alone.
        payload: { item: { ...item }, order: state.saved.length - 1 - index },
      },
    });
  });
  for (const cardId of Object.keys(state.less)) {
    if (!state.less[cardId]) continue;
    rows.push({
      table: 'feed_events',
      key: feedEventKey('hidden', cardId),
      data: { card_id: cardId, event: 'hidden', goal_ref: null, card_type: null, payload: {} },
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Rows -> state

/**
 * Puts a state together from rows. Fields no row carries (the subscription, and
 * the profile fields when there is no profile row) come from `base`. Lists come
 * back in their stored order. Values of the wrong type fall back to `base`; the
 * caller still runs the result through `migrate`, which knows the valid ids.
 */
export function fromRows(rows: readonly LocalRow[], base: Persisted): Persisted {
  const state: Persisted = { ...base, goalIds: [], board: [], planItems: [], saved: [], less: {} };
  const goals: GoalData[] = [];
  const pins: PinData[] = [];
  const plan: PlanItemData[] = [];
  const saved: FeedEventData[] = [];
  for (const row of rows) {
    if (row.table === 'profiles') Object.assign(state, profileFields(row.data, base));
    else if (row.table === 'goals') goals.push(row.data);
    else if (row.table === 'pins') pins.push(row.data);
    else if (row.table === 'plan_items') plan.push(row.data);
    else if (row.data.event === 'saved') saved.push(row.data);
    else if (row.data.event === 'hidden') state.less[row.data.card_id] = true;
  }
  for (const goal of goals.sort(byPosition)) {
    // A goal typed by hand has no id this build can draw yet.
    if (goal.taxonomy_id) state.goalIds.push(goal.taxonomy_id as Persisted['goalIds'][number]);
  }
  for (const pin of pins.sort(byPosition)) {
    const item = boardItem(pin);
    if (item) state.board.push(item);
  }
  for (const item of plan.sort(byPosition)) {
    if (!item.goal_ref) continue;
    state.planItems.push({ id: item.client_id, title: item.title, goal: item.goal_ref as PlanItem['goal'], done: item.done === true });
  }
  saved.sort((a, b) => savedOrder(b) - savedOrder(a) || compare(a.card_id, b.card_id));
  for (const event of saved) state.saved.push(savedItem(event));
  return state;
}

function profileFields(data: ProfileData, base: Persisted): Partial<Persisted> {
  const prefs = asObject(data.prefs);
  const progress = asObject(data.progress);
  return {
    name: str(data.name, base.name),
    city: str(data.city, base.city),
    languages: strings(data.languages, base.languages),
    ageRange: str(data.age_range, ''),
    region: data.region === 'US' || data.region === 'AR' ? data.region : base.region,
    areas: strings(data.areas, base.areas) as Persisted['areas'],
    win: str(data.win, ''),
    why: str(data.why, ''),
    localCards: bool(prefs.localCards, base.localCards),
    selfieShots: num(prefs.selfieShots, base.selfieShots),
    selfieConsent: bool(prefs.selfieConsent, base.selfieConsent),
    futureYouOn: bool(prefs.futureYouOn, base.futureYouOn),
    futureYouReady: bool(prefs.futureYouReady, base.futureYouReady),
    // A row from a build that did not store these keeps what the device has; if that is nothing, `migrate` fills in the pictures that build showed.
    futureYouGoals: strings(prefs.futureYouGoals, base.futureYouGoals) as Persisted['futureYouGoals'],
    feel: str(prefs.feel, base.feel) as Persisted['feel'],
    moreOf: strings(prefs.moreOf, base.moreOf),
    tastes: strings(prefs.tastes, base.tastes),
    avoid: strings(prefs.avoid, base.avoid),
    remTime: str(prefs.remTime, base.remTime),
    remDays: num(prefs.remDays, base.remDays),
    notif: bool(prefs.notif, base.notif),
    selectedPlan:
      prefs.selectedPlan === 'annual' || prefs.selectedPlan === 'monthly' || prefs.selectedPlan === 'winback'
        ? prefs.selectedPlan
        : base.selectedPlan,
    didIt: flags(prefs.didIt, base.didIt),
    phase: str(progress.phase, base.phase) as Persisted['phase'],
    onboardingStep: str(progress.onboardingStep, base.onboardingStep) as Persisted['onboardingStep'],
  };
}

function boardItem(pin: PinData): BoardItem | null {
  const meta = asObject(pin.meta);
  const goalId = str(meta.goalId, pin.goal_client_ids?.[0] ?? '');
  // A pin tied to no goal is a mood picture: the board has no tile for those yet.
  if (!goalId) return null;
  const item: BoardItem & { dropId?: string } = {
    id: pin.client_id,
    goalId: goalId as BoardItem['goalId'],
    kind: pin.kind as BoardItem['kind'],
    label: str(meta.label, pin.title ?? goalId),
    image: num(meta.image, 0),
    createdAt: num(meta.createdAt, Date.parse(pin.created_at ?? '') || 0),
  };
  if (typeof meta.dropId === 'string') item.dropId = meta.dropId;
  return item;
}

function savedItem(event: FeedEventData): SavedItem {
  const item = asObject(asObject(event.payload).item);
  return {
    id: event.card_id,
    title: str(item.title, ''),
    goal: str(item.goal, event.goal_ref ?? '') as SavedItem['goal'],
    img: num(item.img, 0),
    type: str(item.type, event.card_type ?? 'tidbit') as SavedItem['type'],
  };
}

function savedOrder(event: FeedEventData): number {
  return num(asObject(event.payload).order, 0);
}

// ---------------------------------------------------------------------------
// Server rows

/**
 * Reads a row from the server into the same shape `toRows` makes, so the two
 * hash alike. Null for rows this build keeps no local copy of (a `seen` event).
 */
export function fromServer(table: SyncTable, raw: Record<string, unknown>): RemoteRow | null {
  const at = Date.parse(String(raw.client_updated_at ?? '')) || 0;
  const deleted = raw.deleted_at !== null && raw.deleted_at !== undefined;
  const row = localRow(table, raw);
  return row ? { row, at, deleted } : null;
}

function localRow(table: SyncTable, raw: Record<string, unknown>): LocalRow | null {
  switch (table) {
    case 'profiles':
      return {
        table,
        key: PROFILE_KEY,
        data: {
          name: str(raw.name, ''),
          city: str(raw.city, ''),
          locale: str(raw.locale, 'en'),
          languages: strings(raw.languages, []),
          age_range: nullableStr(raw.age_range),
          region: str(raw.region, 'US'),
          areas: strings(raw.areas, []),
          win: nullableStr(raw.win),
          why: nullableStr(raw.why),
          prefs: asObject(raw.prefs),
          progress: asObject(raw.progress),
        },
      };
    case 'goals': {
      const key = str(raw.client_id, '');
      if (!key) return null;
      return {
        table,
        key,
        data: {
          client_id: key,
          taxonomy_id: nullableStr(raw.taxonomy_id),
          custom_text: nullableStr(raw.custom_text),
          source: str(raw.source, 'manual'),
          position: num(raw.position, 0),
          meta: asObject(raw.meta),
        },
      };
    }
    case 'pins': {
      const key = str(raw.client_id, '');
      if (!key) return null;
      const created = Date.parse(String(raw.created_at ?? ''));
      return {
        table,
        key,
        data: {
          client_id: key,
          kind: str(raw.kind, 'photo'),
          goal_client_ids: strings(raw.goal_client_ids, []),
          title: nullableStr(raw.title),
          position: num(raw.position, 0),
          // Postgres writes the same instant another way (+00:00, microseconds).
          created_at: Number.isNaN(created) ? str(raw.created_at, '') : isoOf(created),
          meta: asObject(raw.meta),
        },
      };
    }
    case 'plan_items': {
      const key = str(raw.client_id, '');
      if (!key) return null;
      return {
        table,
        key,
        data: {
          client_id: key,
          title: str(raw.title, ''),
          goal_ref: nullableStr(raw.goal_ref),
          done: raw.done === true,
          position: num(raw.position, 0),
        },
      };
    }
    case 'feed_events': {
      const cardId = str(raw.card_id, '');
      const event = str(raw.event, '');
      if (!cardId || (event !== 'saved' && event !== 'hidden')) return null;
      return {
        table,
        key: feedEventKey(event, cardId),
        data: {
          card_id: cardId,
          event,
          goal_ref: nullableStr(raw.goal_ref),
          card_type: nullableStr(raw.card_type),
          payload: asObject(raw.payload),
        },
      };
    }
  }
}

export type UpsertContext = { userId: string; boardId: string; clientUpdatedAt: string };

/** The full row to upsert: the client's columns, whose row it is, the edit stamp, and no tombstone. */
export function toUpsert(row: LocalRow, ctx: UpsertContext): Record<string, unknown> {
  const stamp = { client_updated_at: ctx.clientUpdatedAt };
  switch (row.table) {
    case 'profiles':
      return { id: ctx.userId, ...row.data, ...stamp } satisfies Tables['profiles']['Insert'];
    case 'goals':
      return { user_id: ctx.userId, board_id: ctx.boardId, ...row.data, ...stamp, deleted_at: null } satisfies Tables['goals']['Insert'];
    case 'pins':
      return { user_id: ctx.userId, board_id: ctx.boardId, ...row.data, ...stamp, deleted_at: null } satisfies Tables['pins']['Insert'];
    case 'plan_items':
      return { user_id: ctx.userId, ...row.data, ...stamp, deleted_at: null } satisfies Tables['plan_items']['Insert'];
    case 'feed_events':
      return { user_id: ctx.userId, ...row.data, ...stamp, deleted_at: null } satisfies Tables['feed_events']['Insert'];
  }
}

/** The columns a table's rows are unique on, as `onConflict` wants them. */
export const CONFLICT_TARGET: Record<SyncTable | 'boards', string> = {
  profiles: 'id',
  boards: 'user_id,client_id',
  goals: 'user_id,client_id',
  pins: 'user_id,client_id',
  plan_items: 'user_id,client_id',
  feed_events: 'user_id,card_id,event',
};

/** The column that holds the owner: a profile is the user. */
export function ownerColumn(table: SyncTable | 'boards' | 'subscription_status'): 'id' | 'user_id' {
  return table === 'profiles' ? 'id' : 'user_id';
}

// ---------------------------------------------------------------------------
// Subscription mirror (read-only)

export type SubscriptionRow = Tables['subscription_status']['Row'];

/**
 * The server's subscription row as the domain's `SubscriptionState`. The app
 * reads this row and never writes it: the store webhook does, with the service
 * role, outside the app.
 */
export function subscriptionFromRow(row: SubscriptionRow | null): SubscriptionState {
  const none: SubscriptionState = { status: 'none' };
  if (!row) return none;
  const planId = row.plan_id === 'annual' || row.plan_id === 'monthly' || row.plan_id === 'winback' ? row.plan_id : null;
  if (!planId) return none;
  const startedAt = row.started_at ?? row.created_at;
  if (row.status === 'trial' && row.trial_ends_at) return { status: 'trial', planId, startedAt, trialEndsAt: row.trial_ends_at };
  if (row.status === 'active' && row.renews_at) return { status: 'active', planId, startedAt, renewsAt: row.renews_at };
  if (row.status === 'expired' && row.expired_at) return { status: 'expired', planId, expiredAt: row.expired_at };
  return none;
}

// ---------------------------------------------------------------------------
// Comparing rows

/** JSON with object keys sorted, so the same data always reads the same (jsonb reorders keys). */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const object = value as Record<string, unknown>;
  const parts: string[] = [];
  for (const key of Object.keys(object).sort()) {
    if (object[key] !== undefined) parts.push(`${JSON.stringify(key)}:${stableStringify(object[key])}`);
  }
  return `{${parts.join(',')}}`;
}

/** A short fingerprint of a row's data (53 bits, cyrb53): enough to tell an edit from no edit. */
export function hashRow(row: LocalRow): string {
  const text = stableStringify(row.data);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// ---------------------------------------------------------------------------

function isoOf(ms: number): string {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

function byPosition(a: { position: number; client_id: string }, b: { position: number; client_id: string }): number {
  return a.position - b.position || compare(a.client_id, b.client_id);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function asObject(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : {};
}

function str<T extends string>(value: unknown, otherwise: T): string | T {
  return typeof value === 'string' ? value : otherwise;
}

function nullableStr(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function num(value: unknown, otherwise: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : otherwise;
}

function bool(value: unknown, otherwise: boolean): boolean {
  return typeof value === 'boolean' ? value : otherwise;
}

function strings(value: unknown, otherwise: readonly string[]): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [...otherwise];
}

function flags(value: unknown, otherwise: Record<string, boolean>): Record<string, boolean> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...otherwise };
  const out: Record<string, boolean> = {};
  for (const [key, on] of Object.entries(value)) if (typeof on === 'boolean') out[key] = on;
  return out;
}
