/**
 * The sync engine. Local storage stays the source of truth: the app reads and
 * writes its own state and never waits for this. The engine watches the state,
 * sends what changed and brings in what other devices changed.
 *
 * All IO goes through what it is given: a client (Supabase, or a fake in
 * tests), a clock and a key-value store. It keeps its own notes under
 * `scrollonward:sync:v1`, apart from the app state: whose data this is, when
 * each row was last edited on this device, how far it has read on the server,
 * and whether something still waits to be sent.
 *
 * Rules:
 * - Push: rows that differ from what was last seen are stamped with the device
 *   clock and upserted; rows that are gone are marked deleted, never removed.
 * - Pull: rows the server changed since the last read. The newer edit wins by
 *   its stamp (a tie keeps the local row); a deleted row is removed locally.
 * - First sign-in: no board on the server means everything local goes up. A
 *   board on the server and nothing worth keeping locally means the local
 *   state is replaced by the server's.
 * - Any failure leaves the work recorded and is tried again later. Nothing
 *   here throws to its callers.
 */
import type { Persisted } from '@/src/state/schema';

import { asFailure, ensureSession, isNetworkFailure, signOutLocal, type SessionApi, type SignOutApi } from './auth';
import {
  BOARD_CLIENT_ID,
  CONFLICT_TARGET,
  SYNC_TABLES,
  fromRows,
  fromServer,
  hashRow,
  ownerColumn,
  parseFeedEventKey,
  parseRowId,
  rowId,
  toRows,
  toUpsert,
  type LocalRow,
  type RemoteRow,
  type SubscriptionRow,
  type SyncTable,
} from './mapping';

export const SYNC_META_KEY = 'scrollonward:sync:v1';
export const PUSH_DEBOUNCE_MS = 1500;
const BATCH = 100;
const PAGE = 500;
const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 5 * 60_000;
/** How long a sent tombstone is remembered, to out-vote a late, older edit from another device. */
const TOMBSTONE_KEEP_MS = 30 * 86_400_000;

// ---------------------------------------------------------------------------
// What the engine needs from a client: the few query-builder calls it makes.

export type DbError = { message: string; code?: string };
export type DbResult<T> = { data: T | null; error: DbError | null };
type DbRow = Record<string, unknown>;

export interface DbFilter extends PromiseLike<DbResult<DbRow[]>> {
  eq(column: string, value: string): DbFilter;
  gt(column: string, value: string): DbFilter;
  gte(column: string, value: string): DbFilter;
  in(column: string, values: readonly string[]): DbFilter;
  order(column: string, options: { ascending: boolean }): DbFilter;
  limit(count: number): DbFilter;
  maybeSingle(): PromiseLike<DbResult<DbRow>>;
}

export interface DbTable {
  select(columns: string): DbFilter;
  upsert(rows: DbRow[], options: { onConflict: string }): PromiseLike<DbResult<unknown>>;
  update(values: DbRow): DbFilter;
}

export interface SyncClient {
  auth: SessionApi & SignOutApi;
  from(table: string): DbTable;
}

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Status

export type SyncStatus = 'local-only' | 'syncing' | 'synced' | 'offline' | 'error';

export type BackendStatus = {
  status: SyncStatus;
  /** `guest`: an anonymous user. `account`: linked to an email or Apple. `none`: not signed in. */
  account: 'none' | 'guest' | 'account';
  /** Why it is local-only, offline or failing. */
  reason?: string;
  /** Local edits not on the server yet. */
  pending: boolean;
  lastSyncedAt: number | null;
  /** The user's subscription row, read from the server. Never written by the app. */
  subscription: SubscriptionRow | null;
};

export const LOCAL_ONLY: BackendStatus = {
  status: 'local-only',
  account: 'none',
  pending: false,
  lastSyncedAt: null,
  subscription: null,
};

// ---------------------------------------------------------------------------
// Notes kept between runs

type RowNote = {
  /** Device clock of the version held here, in ms. 0: age unknown, any server version wins. */
  at: number;
  /** Fingerprint of that version. Missing on a tombstone. */
  h?: string;
  deleted?: true;
  /** Not on the server yet (or the server holds an older version). */
  dirty?: true;
};

export type SyncMeta = {
  version: 1;
  /** Whose rows these notes describe. */
  userId: string | null;
  boardId: string | null;
  /** The first full sync for this user has finished. */
  ready: boolean;
  /** Per table, the newest server `updated_at` read so far. */
  cursors: Partial<Record<SyncTable, string>>;
  rows: Record<string, RowNote>;
  pending: boolean;
  lastSyncedAt: number | null;
};

function freshMeta(userId: string | null = null): SyncMeta {
  return { version: 1, userId, boardId: null, ready: false, cursors: {}, rows: {}, pending: false, lastSyncedAt: null };
}

/** Nothing worth keeping: no goals yet, and onboarding not finished. */
export function isPristine(state: Persisted): boolean {
  return state.goalIds.length === 0 && (state.phase === 'splash' || state.phase === 'onboarding');
}

/** A change to make to the app's state. Pure, so it is safe as a React state updater. */
export type StateUpdate = (current: Persisted) => Persisted;

export type SyncEngineOptions = {
  client: SyncClient;
  now: () => number;
  storage: KeyValueStore;
  /** The state of a new install: the base when another user's data is restored. */
  blank: Persisted;
  /** Cleans a state built from server rows (the schema's `migrate`). */
  sanitize?: (state: Persisted) => Persisted;
  debounceMs?: number;
  /** Wait before the nth retry (0 based). */
  retryDelayMs?: (attempt: number) => number;
};

type Kind = 'push' | 'full';
type Op = { id: string; row: LocalRow | null };
type Pulled = { rows: RemoteRow[]; cursors: Partial<Record<SyncTable, string>>; subscription: SubscriptionRow | null };

export type SyncEngine = ReturnType<typeof createSyncEngine>;

export function createSyncEngine(options: SyncEngineOptions) {
  const { client, now, storage, blank } = options;
  const sanitize = options.sanitize ?? ((state: Persisted) => state);
  const debounceMs = options.debounceMs ?? PUSH_DEBOUNCE_MS;
  const retryDelayMs = options.retryDelayMs ?? ((attempt: number) => Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** attempt));

  let state: Persisted | null = null;
  let apply: ((update: StateUpdate) => void) | null = null;
  let started = false;
  /** The first state after `start` has been seen and the first sync asked for. */
  let kicked = false;

  let meta = freshMeta();
  let metaLoaded = false;

  let status: BackendStatus = LOCAL_ONLY;
  const listeners = new Set<() => void>();

  let running: Promise<void> | null = null;
  let again: Kind | null = null;
  /** Bumped by `reset`: a run that started before it must not write anything after. */
  let epoch = 0;
  let paused = false;
  let missed = false;
  /** The project refused to sign this device in. Asked again only by a full sync (start, foreground). */
  let refused = false;

  let debounce: ReturnType<typeof setTimeout> | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;

  // -------------------------------------------------------------------------
  // Status and notes

  function setStatus(patch: Partial<BackendStatus>): void {
    const next = { ...status, ...patch };
    if (!('reason' in patch)) delete next.reason;
    if (next.reason === undefined) delete next.reason;
    const same = (Object.keys({ ...status, ...next }) as (keyof BackendStatus)[]).every((k) => status[k] === next[k]);
    if (same) return;
    status = next;
    for (const listener of [...listeners]) listener();
  }

  async function loadMeta(): Promise<void> {
    if (metaLoaded) return;
    try {
      const raw = await storage.getItem(SYNC_META_KEY);
      const read = raw ? (JSON.parse(raw) as Partial<SyncMeta> | null) : null;
      if (read && read.version === 1 && read.rows && typeof read.rows === 'object' && read.cursors && typeof read.cursors === 'object') {
        if (!metaLoaded) meta = { ...freshMeta(), ...read } as SyncMeta;
      }
    } catch {
      // Unreadable notes: start them over. The first sync for this user sorts out who has what.
    }
    metaLoaded = true;
  }

  async function saveMeta(): Promise<void> {
    try {
      await storage.setItem(SYNC_META_KEY, JSON.stringify(meta));
    } catch {
      // Notes that could not be written are rebuilt from the state on the next run.
    }
  }

  function hasDirty(): boolean {
    for (const id in meta.rows) if (meta.rows[id].dirty) return true;
    return false;
  }

  function localRows(of: Persisted): Map<string, LocalRow> {
    const map = new Map<string, LocalRow>();
    for (const row of toRows(of)) map.set(rowId(row.table, row.key), row);
    return map;
  }

  /**
   * Notes every local edit since the last look: a new or changed row gets the
   * stamp `at` and waits to be sent; a row that is gone becomes a tombstone.
   */
  function absorb(current: Persisted, at: number = now()): void {
    const here = localRows(current);
    for (const [id, row] of here) {
      const h = hashRow(row);
      const known = meta.rows[id];
      if (!known || known.deleted || known.h !== h) meta.rows[id] = { at, h, dirty: true };
    }
    const time = now();
    for (const id of Object.keys(meta.rows)) {
      if (here.has(id)) continue;
      const known = meta.rows[id];
      if (!known.deleted) meta.rows[id] = { at, deleted: true, dirty: true };
      else if (!known.dirty && time - known.at > TOMBSTONE_KEEP_MS) delete meta.rows[id];
    }
    meta.pending = hasDirty();
  }

  // -------------------------------------------------------------------------
  // Server reads

  async function rowsOf(query: PromiseLike<DbResult<DbRow[]>>): Promise<DbRow[]> {
    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  }

  async function findBoardId(userId: string): Promise<string | null> {
    const { data, error } = await client
      .from('boards')
      .select('id')
      .eq('user_id', userId)
      .eq('client_id', BOARD_CLIENT_ID)
      .maybeSingle();
    if (error) throw error;
    return data && typeof data.id === 'string' ? data.id : null;
  }

  /** The board row comes first: goals and pins point at its id. */
  async function ensureBoardId(userId: string): Promise<string> {
    const found = await findBoardId(userId);
    if (found) return found;
    const row = { user_id: userId, client_id: BOARD_CLIENT_ID, client_updated_at: iso(now()), deleted_at: null };
    const { error } = await client.from('boards').upsert([row], { onConflict: CONFLICT_TARGET.boards });
    if (error) throw error;
    const made = await findBoardId(userId);
    if (!made) throw new Error('The board row could not be created');
    return made;
  }

  /**
   * Every row of a table changed after `cursor`, oldest first. Pages by value,
   * not by offset: the next page starts at the last timestamp seen (inclusive,
   * skipping what it already has), so rows written while it reads are not lost.
   */
  async function changedRows(table: SyncTable, userId: string, cursor: string | undefined): Promise<DbRow[]> {
    const out: DbRow[] = [];
    const seen = new Set<string>();
    let from = cursor;
    let inclusive = false;
    let limit = PAGE;
    for (;;) {
      let query = client.from(table).select('*').eq(ownerColumn(table), userId);
      if (from) query = inclusive ? query.gte('updated_at', from) : query.gt('updated_at', from);
      const page = await rowsOf(query.order('updated_at', { ascending: true }).order('id', { ascending: true }).limit(limit));
      let fresh = 0;
      for (const row of page) {
        const mark = `${String(row.id)}@${String(row.updated_at)}`;
        if (seen.has(mark)) continue;
        seen.add(mark);
        out.push(row);
        fresh++;
      }
      if (page.length < limit) return out;
      // A full page of rows already seen: more rows share that timestamp than a page holds.
      if (fresh === 0) limit *= 2;
      from = String(page[page.length - 1].updated_at);
      inclusive = true;
    }
  }

  async function pull(userId: string, cursors: SyncMeta['cursors']): Promise<Pulled> {
    // Read only: the app never writes this table.
    const subscriptionRow = client.from('subscription_status').select('*').eq('user_id', userId).maybeSingle();
    const [subscription, tables] = await Promise.all([
      subscriptionRow,
      Promise.all(SYNC_TABLES.map((table) => changedRows(table, userId, cursors[table]))),
    ]);
    if (subscription.error) throw subscription.error;
    const pulled: Pulled = { rows: [], cursors: {}, subscription: (subscription.data as SubscriptionRow | null) ?? null };
    SYNC_TABLES.forEach((table, i) => {
      const raw = tables[i];
      for (const row of raw) {
        const remote = fromServer(table, row);
        if (remote) pulled.rows.push(remote);
      }
      if (raw.length) pulled.cursors[table] = String(raw[raw.length - 1].updated_at);
    });
    return pulled;
  }

  // -------------------------------------------------------------------------
  // Bringing server rows in

  function emit(next: Persisted, update: StateUpdate): void {
    state = next;
    apply?.(update);
  }

  /** After server rows went through `sanitize`: note what the state really holds for them, so a cleaned-up row is not read as a local edit. */
  function settle(ids: Iterable<string>, next: Persisted): void {
    const here = localRows(next);
    for (const id of ids) {
      const known = meta.rows[id];
      if (!known || known.deleted) continue;
      const local = here.get(id);
      // The server has a row this build cannot hold: leave it alone there, and keep no note of it.
      if (!local) delete meta.rows[id];
      else known.h = hashRow(local);
    }
  }

  /** Last write wins, row by row. Returns what to change locally. */
  function merge(pulled: Pulled, current: Persisted): void {
    const ops: Op[] = [];
    for (const remote of pulled.rows) {
      const id = rowId(remote.row.table, remote.row.key);
      const known = meta.rows[id];
      if (known && known.at > remote.at) {
        // The local edit is newer: keep it and send it again.
        known.dirty = true;
        continue;
      }
      if (known && known.at === remote.at) {
        // A tie keeps the local row. It is sent only if it was already waiting: two devices
        // that each re-sent on a tie would overwrite each other on every sync.
        const same = remote.deleted ? known.deleted === true : !known.deleted && known.h === hashRow(remote.row);
        if (same) delete known.dirty;
        continue;
      }
      if (remote.deleted) {
        if (!known) continue;
        meta.rows[id] = { at: remote.at, deleted: true };
        ops.push({ id, row: null });
      } else {
        meta.rows[id] = { at: remote.at, h: hashRow(remote.row) };
        ops.push({ id, row: remote.row });
      }
    }
    meta.cursors = { ...meta.cursors, ...pulled.cursors };
    if (!ops.length) return;
    const update: StateUpdate = (base) => {
      const rows = localRows(base);
      for (const op of ops) {
        if (op.row) rows.set(op.id, op.row);
        else rows.delete(op.id);
      }
      return sanitize(fromRows([...rows.values()], base));
    };
    const next = update(current);
    settle(ops.map((op) => op.id), next);
    emit(next, update);
  }

  /** Replaces the local state with the server's: a new install of a known user. */
  function restore(userId: string, boardId: string, pulled: Pulled, base: Persisted): void {
    const latest = new Map<string, RemoteRow>();
    for (const remote of pulled.rows) latest.set(rowId(remote.row.table, remote.row.key), remote);
    const alive = [...latest.values()].filter((remote) => !remote.deleted);
    const next = sanitize(fromRows(alive.map((remote) => remote.row), base));
    meta = { ...freshMeta(userId), boardId, cursors: { ...pulled.cursors } };
    for (const [id, remote] of latest) {
      meta.rows[id] = remote.deleted ? { at: remote.at, deleted: true } : { at: remote.at, h: hashRow(remote.row) };
    }
    settle(latest.keys(), next);
    emit(next, () => next);
  }

  // -------------------------------------------------------------------------
  // Sending local edits

  async function push(userId: string, current: Persisted): Promise<void> {
    const dirty = Object.keys(meta.rows).filter((id) => meta.rows[id].dirty);
    if (!dirty.length) return;
    if (!meta.boardId) meta.boardId = await ensureBoardId(userId);
    const boardId = meta.boardId;
    const here = localRows(current);
    const time = now();

    const upserts = new Map<SyncTable, { id: string; note: RowNote; row: DbRow }[]>();
    // Tombstones that share a table, an event and a stamp go in one request.
    const tombstones = new Map<string, { table: SyncTable; event: string | null; at: number; keys: string[]; notes: [string, RowNote][] }>();
    for (const id of dirty) {
      const note = meta.rows[id];
      // A row whose age was unknown and that the server did not have: it is new now.
      if (!note.at) note.at = time;
      const { table, key } = parseRowId(id);
      if (note.deleted) {
        const event = table === 'feed_events' ? parseFeedEventKey(key).event : null;
        const group = `${table}|${event ?? ''}|${note.at}`;
        const entry = tombstones.get(group) ?? { table, event, at: note.at, keys: [], notes: [] };
        entry.keys.push(event ? parseFeedEventKey(key).cardId : key);
        entry.notes.push([id, note]);
        tombstones.set(group, entry);
        continue;
      }
      const local = here.get(id);
      if (!local) continue;
      const list = upserts.get(table) ?? [];
      list.push({ id, note, row: toUpsert(local, { userId, boardId, clientUpdatedAt: iso(note.at) }) });
      upserts.set(table, list);
    }

    /** Sent and still the version noted: it is on the server now. */
    const sent = (id: string, note: RowNote) => {
      if (meta.rows[id] === note) delete note.dirty;
    };

    for (const table of SYNC_TABLES) {
      const list = upserts.get(table) ?? [];
      for (let i = 0; i < list.length; i += BATCH) {
        const batch = list.slice(i, i + BATCH);
        const { error } = await client.from(table).upsert(batch.map((entry) => entry.row), { onConflict: CONFLICT_TARGET[table] });
        if (error) throw error;
        for (const entry of batch) sent(entry.id, entry.note);
      }
    }
    for (const { table, event, at, keys, notes } of tombstones.values()) {
      // A profile has no tombstone: it lives as long as the user.
      if (table === 'profiles') continue;
      for (let i = 0; i < keys.length; i += BATCH) {
        let query = client.from(table).update({ deleted_at: iso(at), client_updated_at: iso(at) }).eq('user_id', userId);
        if (event) query = query.eq('event', event);
        const { error } = await query.in(event ? 'card_id' : 'client_id', keys.slice(i, i + BATCH));
        if (error) throw error;
        for (const [id, note] of notes.slice(i, i + BATCH)) sent(id, note);
      }
    }
  }

  // -------------------------------------------------------------------------
  // One run

  async function runOnce(kind: Kind): Promise<void> {
    const mine = epoch;
    const stale = () => mine !== epoch;
    try {
      await loadMeta();
      if (stale() || !state) return;
      if (kind === 'push') {
        // Signing in is asked again on the next start or foreground, not on every edit.
        if (refused) return;
        if (meta.userId && meta.ready) {
          absorb(state);
          if (!meta.pending) return;
          // Stamps are saved before the network is tried, so a closed app loses none.
          await saveMeta();
          if (stale()) return;
        }
      }

      const session = await ensureSession(client.auth);
      if (stale()) return;
      if (!session.ok) {
        refused = session.status === 'local-only';
        setStatus({ status: session.status, account: 'none', reason: session.reason, pending: meta.pending });
        if (!refused) scheduleRetry();
        return;
      }
      refused = false;
      const userId = session.userId;
      setStatus({ status: 'syncing', account: session.anonymous ? 'guest' : 'account', pending: meta.pending });

      let subscription = status.subscription;
      let pulled = false;
      if (meta.userId !== userId) {
        // First sync for this user on this device.
        const boardId = await findBoardId(userId);
        if (stale()) return;
        const foreign = meta.userId !== null;
        if (boardId && (foreign || isPristine(state))) {
          const server = await pull(userId, {});
          if (stale()) return;
          restore(userId, boardId, server, foreign ? blank : state);
          subscription = server.subscription;
          pulled = true;
        } else {
          meta = { ...freshMeta(userId), boardId };
          // No board on the server: every local row is new. A board on both sides: where
          // both hold a row the server's wins (stamp 0), and the rest is added.
          absorb(state, boardId ? 0 : now());
        }
      }

      absorb(state);
      await saveMeta();
      if (stale()) return;

      if (!pulled && (kind === 'full' || !meta.ready)) {
        const server = await pull(userId, meta.cursors);
        if (stale()) return;
        // Edits made while the request was out are stamped before the two sides are compared.
        absorb(state);
        merge(server, state);
        subscription = server.subscription;
        pulled = true;
      }

      await push(userId, state);
      if (stale()) return;
      if (pulled) meta.ready = true;
      meta.pending = hasDirty();
      meta.lastSyncedAt = now();
      await saveMeta();
      if (stale()) return;
      attempt = 0;
      setStatus({ status: 'synced', pending: meta.pending, lastSyncedAt: meta.lastSyncedAt, subscription });
    } catch (e) {
      if (stale()) return;
      const failure = asFailure(e);
      meta.pending = hasDirty() || !meta.ready;
      await saveMeta();
      if (stale()) return;
      const offline = isNetworkFailure(failure);
      setStatus({ status: offline ? 'offline' : 'error', reason: offline ? 'No connection' : failure.message, pending: meta.pending });
      scheduleRetry();
    }
  }

  function scheduleRetry(): void {
    if (retry || !started) return;
    retry = setTimeout(() => {
      retry = null;
      void request('full');
    }, retryDelayMs(attempt++));
  }

  /** One run at a time. Requests made while one runs fold into a single follow-up. */
  function request(kind: Kind): Promise<void> {
    if (!started) return Promise.resolve();
    if (paused) {
      missed = true;
      return Promise.resolve();
    }
    if (running) {
      again = again === 'full' || kind === 'full' ? 'full' : 'push';
      return running;
    }
    const loop = async () => {
      let next: Kind | null = kind;
      while (next && !paused) {
        again = null;
        await runOnce(next).catch(() => undefined);
        next = again;
      }
      again = null;
    };
    running = loop().finally(() => {
      running = null;
    });
    return running;
  }

  function clearTimers(): void {
    if (debounce) clearTimeout(debounce);
    if (retry) clearTimeout(retry);
    debounce = null;
    retry = null;
  }

  // -------------------------------------------------------------------------

  return {
    /** Starts syncing. `onRemote` receives every change that came from the server. */
    start(onRemote: (update: StateUpdate) => void): void {
      apply = onRemote;
      started = true;
      kicked = false;
    },

    stop(): void {
      // A run still out must not note server rows as taken in when nobody is left to take them in.
      epoch++;
      started = false;
      apply = null;
      clearTimers();
    },

    /** The app's state changed. The first one after `start` syncs right away; later ones are sent after a pause. */
    stateChanged(next: Persisted): void {
      state = next;
      if (!started) return;
      if (!kicked) {
        kicked = true;
        void request('full');
        return;
      }
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        debounce = null;
        void request('push');
      }, debounceMs);
    },

    /** Pull, then push, now: on foreground, on retry, or by hand. Resolves when the run (and a folded-in follow-up) ends. */
    sync(): Promise<void> {
      if (retry) clearTimeout(retry);
      retry = null;
      return request('full');
    },

    /** Sends waiting edits now instead of after the pause: the app is going to the background. */
    flush(): Promise<void> {
      if (!debounce) return running ?? Promise.resolve();
      clearTimeout(debounce);
      debounce = null;
      return request('push');
    },

    /** Forgets the sync notes and signs out on this device. Local app state is the caller's to clear. */
    async reset(): Promise<void> {
      epoch++;
      paused = true;
      clearTimers();
      attempt = 0;
      again = null;
      try {
        await running?.catch(() => undefined);
        meta = freshMeta();
        metaLoaded = true;
        await storage.removeItem(SYNC_META_KEY).catch(() => undefined);
        await signOutLocal(client.auth);
      } finally {
        refused = false;
        paused = false;
      }
      setStatus({ ...LOCAL_ONLY, reason: 'Signed out' });
      // A change that arrived meanwhile (the cleared state) starts over as a new guest.
      const rerun = missed && started;
      missed = false;
      if (rerun) void request('full');
    },

    getStatus(): BackendStatus {
      return status;
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}
