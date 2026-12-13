/**
 * An in-memory stand-in for the Supabase project, for jest. It answers only
 * the calls the sync engine and the auth helpers make:
 *
 *   from(table).select('*').eq().gt().gte().in().order().limit() / .maybeSingle()
 *   from(table).upsert(rows, { onConflict })
 *   from(table).update(values).eq().in()
 *   auth.getSession / signInAnonymously / signOut / updateUser / linkIdentity / signInWithIdToken
 *
 * and behaves like the real schema where sync depends on it: rows belong to
 * the signed-in user (row level security), unique keys decide insert or
 * update, goals and pins need the user's board, `updated_at` is the server
 * clock, and `subscription_status` cannot be written by a client.
 *
 *   const server = createFakeSupabase();
 *   const phone = server.connect();           // its own session, the shared database
 *   const tablet = server.connect(phone.auth.user());
 */
import type { AuthFailure, AuthSession, AuthUser } from '@/src/services/backend/auth';
import type { DbError, DbFilter, DbResult, DbTable, SyncClient } from '@/src/services/backend/sync';

type Row = Record<string, unknown>;
type Call = { table: string; op: 'select' | 'upsert' | 'update'; rows?: Row[] };

const OWNER: Record<string, string> = { profiles: 'id' };
const NETWORK_ERROR: DbError = { message: 'TypeError: Network request failed' };
const READ_ONLY = ['subscription_status'];

export type FakeAuth = SyncClient['auth'] & {
  updateUser(attributes: { email: string }): Promise<{ data: { user: AuthUser | null }; error: AuthFailure | null }>;
  linkIdentity(credentials: { provider: 'apple'; token: string; nonce?: string }): Promise<{ data: { session: AuthSession | null }; error: AuthFailure | null }>;
  signInWithIdToken(credentials: { provider: 'apple'; token: string; nonce?: string }): Promise<{ data: { session: AuthSession | null }; error: AuthFailure | null }>;
  /** The signed-in user, or null. */
  user(): AuthUser | null;
  /** How many times an anonymous sign-in was asked for. */
  signIns: number;
};

export type FakeClient = { auth: FakeAuth; from(table: string): DbTable };

export type FakeSupabase = ReturnType<typeof createFakeSupabase>;

export function createFakeSupabase(options: { anonymousSignIns?: boolean; startAt?: number } = {}) {
  const tables: Record<string, Row[]> = {};
  const calls: Call[] = [];
  let users = 0;
  let ids = 0;
  // The server clock: one millisecond later for every write, whatever the device clocks say.
  let clock = options.startAt ?? Date.UTC(2026, 11, 13, 15, 0, 0);
  let failures: DbError[] = [];
  const conditional: { test: (call: Call) => boolean; error: DbError }[] = [];
  let gate: Promise<void> | null = null;

  const server = {
    tables,
    /** Every database request made, in order. */
    calls,
    anonymousSignIns: options.anonymousSignIns ?? true,
    /** True: every request fails the way a dropped connection does. */
    offline: false,

    /** Rows of a table, tombstones included. */
    rows(table: string): Row[] {
      return tables[table] ?? [];
    },
    /** The next `count` database requests fail with `error`. */
    failNext(count = 1, error: DbError = { message: 'permission denied', code: '42501' }): void {
      failures = Array.from({ length: count }, () => error);
    },
    /** The next request that matches fails, as a dropped connection unless told otherwise. */
    failWhen(test: (call: Call) => boolean, error: DbError = NETWORK_ERROR): void {
      conditional.push({ test, error });
    },
    /** Holds every database request until the returned function is called. */
    hold(): () => void {
      let release: () => void = () => undefined;
      gate = new Promise<void>((resolve) => {
        release = () => {
          gate = null;
          resolve();
        };
      });
      return release;
    },
    /** Writes a row as the service role would (no session, no checks): another device, or a webhook. */
    seed(table: string, row: Row): Row {
      const made = { ...defaultsFor(table), ...row, updated_at: tick() };
      (tables[table] ??= []).push(made);
      return made;
    },
    /** Changes a stored row as the service role would. */
    touch(table: string, match: (row: Row) => boolean, values: Row): void {
      for (const row of tables[table] ?? []) if (match(row)) Object.assign(row, values, { updated_at: tick() });
    },
    newUser(anonymous = true): AuthUser {
      return { id: `user-${++users}`, is_anonymous: anonymous, email: null };
    },
    /** A device: its own session on the shared database. */
    connect(user: AuthUser | null = null): FakeClient {
      let session: AuthSession | null = user ? { user } : null;
      const offline = (): AuthFailure => ({ name: 'AuthRetryableFetchError', message: 'Network request failed', status: 0 });
      const auth: FakeAuth = {
        signIns: 0,
        user: () => session?.user ?? null,
        async getSession() {
          return { data: { session }, error: null };
        },
        async signInAnonymously() {
          auth.signIns++;
          if (server.offline) return { data: { session: null }, error: offline() };
          if (!server.anonymousSignIns) {
            return {
              data: { session: null },
              error: { name: 'AuthApiError', message: 'Anonymous sign-ins are disabled', status: 422, code: 'anonymous_provider_disabled' },
            };
          }
          session = { user: server.newUser() };
          return { data: { session }, error: null };
        },
        async signOut() {
          session = null;
          return { error: null };
        },
        async updateUser({ email }) {
          if (server.offline) return { data: { user: null }, error: offline() };
          if (!session) return { data: { user: null }, error: { message: 'Auth session missing!', status: 400 } };
          // Same user id: the guest becomes an account once the email is confirmed.
          session = { user: { ...session.user, email, is_anonymous: false } };
          return { data: { user: session.user }, error: null };
        },
        async linkIdentity() {
          if (!session) return { data: { session: null }, error: { message: 'Auth session missing!', status: 400 } };
          session = { user: { ...session.user, is_anonymous: false } };
          return { data: { session }, error: null };
        },
        async signInWithIdToken({ token }) {
          session = { user: { id: `apple-${token}`, is_anonymous: false, email: null } };
          return { data: { session }, error: null };
        },
      };

      /** Runs one request: waits at the gate, fails if told to, then answers for this session. */
      async function request<T>(table: string, op: Call['op'], rows: Row[] | undefined, run: (userId: string) => DbResult<T>): Promise<DbResult<T>> {
        const call: Call = { table, op, rows };
        calls.push(call);
        if (gate) await gate;
        if (server.offline) return { data: null, error: NETWORK_ERROR };
        const failure = failures.shift();
        if (failure) return { data: null, error: failure };
        const hit = conditional.findIndex((entry) => entry.test(call));
        if (hit >= 0) return { data: null, error: conditional.splice(hit, 1)[0].error };
        if (!session) return { data: null, error: { message: 'permission denied (no session)', code: '42501' } };
        return run(session.user.id);
      }

      function filter(table: string, op: 'select' | 'update', values?: Row): DbFilter {
        const tests: ((row: Row) => boolean)[] = [];
        const orders: { column: string; ascending: boolean }[] = [];
        let max = Infinity;
        const mine = (userId: string) =>
          (tables[table] ?? []).filter((row) => row[OWNER[table] ?? 'user_id'] === userId && tests.every((test) => test(row)));
        const run = (userId: string): DbResult<Row[]> => {
          const found = mine(userId);
          if (op === 'update') {
            if (READ_ONLY.includes(table)) return { data: null, error: { message: `permission denied for table ${table}`, code: '42501' } };
            for (const row of found) Object.assign(row, values, { updated_at: tick() });
            return { data: null, error: null };
          }
          const sorted = [...found].sort((a, b) => {
            for (const { column, ascending } of orders) {
              const x = String(a[column]);
              const y = String(b[column]);
              if (x !== y) return (x < y ? -1 : 1) * (ascending ? 1 : -1);
            }
            return 0;
          });
          return { data: sorted.slice(0, max).map(copy), error: null };
        };
        const query: DbFilter = {
          eq(column, value) {
            tests.push((row) => row[column] === value);
            return query;
          },
          gt(column, value) {
            tests.push((row) => String(row[column]) > value);
            return query;
          },
          gte(column, value) {
            tests.push((row) => String(row[column]) >= value);
            return query;
          },
          in(column, list) {
            tests.push((row) => list.includes(String(row[column])));
            return query;
          },
          order(column, { ascending }) {
            orders.push({ column, ascending });
            return query;
          },
          limit(count) {
            max = count;
            return query;
          },
          maybeSingle() {
            return request(table, op, undefined, (userId) => {
              const { data, error } = run(userId);
              if (error || !data) return { data: null, error };
              if (data.length > 1) return { data: null, error: { message: 'JSON object requested, multiple rows returned', code: 'PGRST116' } };
              return { data: data[0] ?? null, error: null };
            });
          },
          then(onFulfilled, onRejected) {
            return request(table, op, values ? [values] : undefined, run).then(onFulfilled, onRejected);
          },
        };
        return query;
      }

      function upsert(table: string, rows: Row[], onConflict: string): Promise<DbResult<unknown>> {
        return request(table, 'upsert', rows, (userId) => {
          if (READ_ONLY.includes(table)) return { data: null, error: { message: `permission denied for table ${table}`, code: '42501' } };
          const owner = OWNER[table] ?? 'user_id';
          const keys = onConflict.split(',');
          const columns = Object.keys(rows[0] ?? {}).sort().join();
          // One statement: every row passes or none is written.
          const next = (tables[table] ?? []).map((row) => row);
          const at = tick();
          for (const sent of rows) {
            // PostgREST wants every object of a bulk upsert to have the same keys.
            if (Object.keys(sent).sort().join() !== columns) return { data: null, error: { message: 'All object keys must match', code: 'PGRST102' } };
            const row = { [owner]: userId, ...sent };
            if (row[owner] !== userId) return { data: null, error: { message: `new row violates row-level security policy for table "${table}"`, code: '42501' } };
            // Goals and pins must sit on a board of the same user.
            if (table === 'goals' || table === 'pins') {
              const board = (tables.boards ?? []).find((b) => b.id === row.board_id && b.user_id === userId);
              if (!board) return { data: null, error: { message: `new row violates row-level security policy for table "${table}"`, code: '42501' } };
            }
            const at0 = next.findIndex((old) => keys.every((key) => old[key] === row[key]));
            if (at0 >= 0) next[at0] = { ...next[at0], ...row, updated_at: at };
            else next.push({ ...defaultsFor(table), ...row, updated_at: at });
          }
          tables[table] = next;
          return { data: null, error: null };
        });
      }

      return {
        auth,
        from(table) {
          return {
            select: () => filter(table, 'select'),
            upsert: (rows, { onConflict }) => upsert(table, rows, onConflict),
            update: (values) => filter(table, 'update', values),
          };
        },
      };
    },
  };

  function tick(): string {
    clock += 1;
    // As Postgres writes a timestamptz: microseconds and a numeric offset.
    return new Date(clock).toISOString().replace('Z', '000+00:00');
  }

  /** Column defaults the schema fills in on insert. */
  function defaultsFor(table: string): Row {
    const created = new Date(clock).toISOString().replace('Z', '000+00:00');
    const base: Row = { created_at: created, updated_at: created };
    if (table === 'subscription_status') return base;
    if (table === 'profiles') return { ...base, client_updated_at: created };
    return { ...base, id: `row-${++ids}`, client_updated_at: created, deleted_at: null };
  }

  return server;
}

/** jsonb does not keep key order: hand rows back with their keys shuffled, so nothing depends on it. */
function copy(row: Row): Row {
  return JSON.parse(JSON.stringify(row, (_key, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const source = value as Row;
    const out: Row = {};
    for (const key of Object.keys(source).sort().reverse()) out[key] = source[key];
    return out;
  })) as Row;
}

/** A key-value store in memory: one device's AsyncStorage. */
export function createMemoryStore() {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(key: string) {
      return data.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      data.set(key, value);
    },
    async removeItem(key: string) {
      data.delete(key);
    },
  };
}
