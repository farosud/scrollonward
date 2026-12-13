/**
 * The feed engine: one endless, mixed, positive stream of cards for a set of goals.
 *
 * - Sources (src/services/content) are asked page by page, per goal.
 * - A weighted round robin picks the next card kind and goal, so no kind and
 *   no goal takes over, and the same kind or goal does not come twice in a row
 *   when there is another choice.
 * - Every item has a stable key. A key (or the same words under another key)
 *   is shown once; when a source runs out, its cards come back as "revisit"
 *   variants with new ids, so the feed never ends.
 * - The random order is seeded and the clock is passed in: same seed, same feed.
 *
 * Pure TypeScript: no React, no bundled art. `cards.ts` turns the output into
 * what the Feed screen renders.
 */
import { MILESTONES } from '@/src/data/feed';
import type { CardType } from '@/src/domain';
import { resolveCity } from '@/src/services/content/city';
import { resolveGoal } from '@/src/services/content/goals';
import { createRng, hash, type Rng } from '@/src/services/content/rng';
import { guardItem } from '@/src/services/content/tone';
import type { CatalogKey, CityInfo, ContentItem, FeedTextSource, GoalInfo, Locale, SourceAdapter } from '@/src/services/content/types';

/** One card of the feed, before it gets a picture. */
export type EngineCard = ContentItem & {
  /** Unique within a feed. The content key, plus a suffix for revisits. */
  id: string;
  /** Position in the feed. */
  index: number;
  goalInfo: GoalInfo;
  nextInfo?: GoalInfo;
  /** 0 the first time a card is shown, 1 and up when it comes back. */
  lap: number;
};

export type EngineRequest = {
  /** Demo ids, taxonomy ids or chip text, in the user's order. */
  goals: string[];
  /** From the previous page. Opaque: pass it back as it came. */
  cursor?: string;
  limit?: number;
  city?: string;
  locale?: string;
  /** False hides nearby places and events. */
  local?: boolean;
  /** Only these card kinds (Explore uses this). */
  only?: CardType[];
};

/** `nextCursor` is always set: there is no last page. */
export type EnginePage = { items: EngineCard[]; nextCursor: string };

export type FeedEngineOptions = {
  adapters: SourceAdapter[];
  /** Fixes the order. Defaults to the day number of `now()`, so the feed changes daily. */
  seed?: number | string;
  now?: () => number;
  weights?: Partial<Record<CardType, number>>;
  /** How many feeds are kept in memory at once. */
  maxSessions?: number;
  /**
   * AI text, when AI is on. It answers from memory or not at all, so a page is
   * never held up: the recap is dealt as written here and reads better the
   * next time, once the AI's words for it have arrived.
   */
  text?: FeedTextSource;
};

/** New AI copy asked for per page, at most, for the cards the engine writes itself. */
const AI_COPY_PER_PAGE = 2;

export type FeedEngine = { page(req: EngineRequest): Promise<EnginePage>; adapters: SourceAdapter[] };

/**
 * The rhythm, per 13 cards or so: 5 lessons, a tidbit and a tip carousel, a
 * place, an event, and now and then a nudge, a creator, a divider, a future
 * you moment or a recap. A rhythm, not a limit.
 */
export const DEFAULT_WEIGHTS: Record<CardType, number> = {
  lesson: 5,
  tidbit: 1.25,
  tip: 1.25,
  school: 1,
  event: 1,
  nudge: 0.75,
  creator: 0.75,
  adjacent: 0.75,
  future: 0.4,
  recap: 0.35,
};

const SOURCE_TYPES: readonly CardType[] = ['lesson', 'tidbit', 'tip', 'school', 'event'];
const ALL_TYPES = Object.keys(DEFAULT_WEIGHTS) as CardType[];
const MAX_PAGES_PER_LANE = 40;

const REFRAMES = [
  'Worth a second look. It clicks faster the second time.',
  'You have come a way since you first saw this.',
  'A favorite from earlier, back for a quick refresh.',
];

const NEIGHBORS: Record<CatalogKey, CatalogKey[]> = {
  tango: ['bando', 'calm', 'french'],
  paris: ['french', 'read', 'cook'],
  french: ['paris', 'read', 'calm'],
  run: ['hike', 'calm', 'cook'],
  calm: ['read', 'run', 'hike'],
  hike: ['run', 'calm', 'paris'],
  pottery: ['cook', 'calm', 'read'],
  cook: ['pottery', 'read', 'french'],
  read: ['calm', 'french', 'paris'],
  bando: ['tango', 'read', 'calm'],
};

type Queued = { item: ContentItem; lap: number };
type Pool = { queue: Queued[]; archive: ContentItem[]; lap: number; dead: boolean; last?: string };
type Lane = { cursor?: string; exhausted: boolean; pages: number };

type Session = {
  id: string;
  sig: string;
  salt: string;
  /** Cards made so far, plus the ones already promised to a page in flight. */
  planned: number;
  pos: number;
  goals: GoalInfo[];
  city: CityInfo;
  locale: Locale;
  weights: Record<CardType, number>;
  rng: Rng;
  typeCredit: Record<string, number>;
  goalCredit: Map<string, number>;
  pools: Map<string, Pool>;
  lanes: Map<string, Lane>;
  seen: Set<string>;
  emitted: Set<string>;
  counts: Map<string, number>;
  lastType?: CardType;
  lastGoal?: string;
  /** AI copy this page may still ask for. Reset for every page. */
  copyBudget: number;
  chain: Promise<unknown>;
  pages: Map<string, Promise<EnginePage>>;
};

const CURSOR = /^so1\.([a-z0-9]+)\.([a-z0-9]+)$/;

export function encodeCursor(sessionId: string, pos: number): string {
  return `so1.${sessionId}.${pos.toString(36)}`;
}

export function decodeCursor(cursor: string | undefined): { sessionId: string; pos: number } | null {
  const m = cursor ? CURSOR.exec(cursor) : null;
  if (!m) return null;
  const pos = parseInt(m[2], 36);
  return Number.isFinite(pos) ? { sessionId: m[1], pos } : null;
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, ' ').trim();

/** The same words under two keys count as one card. */
function fingerprint(item: ContentItem): string {
  if (item.type === 'tidbit') return `fp:tidbit:${plain(item.body)}`;
  if (item.type === 'tip') return `fp:tip:${plain((item.tips ?? []).map((t) => t.title).join('|'))}`;
  if (item.type === 'school') return `fp:school:${plain(`${item.place?.name}|${item.place?.where}`)}`;
  if (item.type === 'event') return `fp:event:${plain(item.title)}:${item.event?.startsAt}`;
  return `fp:${item.type}:${item.goal}:${plain(item.title)}`;
}

/** A card that is coming back: same content, new id, reframed so it reads as a return. */
function revisit(item: ContentItem, lap: number, n: number): ContentItem {
  const key = `${item.key}~r${lap}`;
  const again = `${item.kicker} · again`;
  switch (item.type) {
    case 'lesson':
      return { ...item, key, kicker: again, body: REFRAMES[(n + lap) % REFRAMES.length] };
    case 'tidbit':
      return { ...item, key, kicker: again, title: 'Remember this one?' };
    case 'tip': {
      const tips = item.tips ?? [];
      const turn = tips.length ? lap % tips.length : 0;
      return { ...item, key, kicker: again, title: '3 tips worth repeating', tips: [...tips.slice(turn), ...tips.slice(0, turn)] };
    }
    case 'school':
      return { ...item, key, kicker: 'Still near you' };
    case 'event':
      return { ...item, key, body: `Still time to plan it. ${item.body}` };
    default:
      return { ...item, key };
  }
}

export function createFeedEngine(opts: FeedEngineOptions): FeedEngine {
  const { adapters, now = Date.now, maxSessions = 8 } = opts;
  const baseWeights = { ...DEFAULT_WEIGHTS, ...opts.weights };
  const sessions = new Map<string, Session>();
  let made = 0;

  const serves = (type: CardType) => adapters.filter((a) => (a.types as readonly CardType[]).includes(type));

  function open(req: EngineRequest, sig: string, start: number, orphan: boolean): Session {
    made += 1;
    const id = made.toString(36);
    const city = resolveCity(req.city);
    const weights = { ...baseWeights };
    for (const t of ALL_TYPES) {
      if (req.only && !req.only.includes(t)) weights[t] = 0;
      if (req.local === false && (t === 'school' || t === 'event')) weights[t] = 0;
      if (SOURCE_TYPES.includes(t) && !serves(t).length) weights[t] = 0;
    }
    const seed = opts.seed ?? Math.floor(now() / 86_400_000);
    const s: Session = {
      id,
      sig,
      // A cursor from a feed this engine no longer holds: carry on, with ids that cannot clash.
      salt: orphan ? `x${id}` : '',
      planned: start,
      pos: start,
      goals: [],
      city,
      locale: req.locale === 'es' ? 'es' : 'en',
      weights,
      rng: createRng(hash(`${seed}|${req.goals.join(',')}|${sig}|${start}`)),
      typeCredit: {},
      goalCredit: new Map(),
      pools: new Map(),
      lanes: new Map(),
      seen: new Set(),
      emitted: new Set(),
      counts: new Map(),
      copyBudget: AI_COPY_PER_PAGE,
      chain: Promise.resolve(),
      pages: new Map(),
    };
    sessions.set(id, s);
    while (sessions.size > maxSessions) sessions.delete(sessions.keys().next().value as string);
    return s;
  }

  function setGoals(s: Session, refs: string[]) {
    const goals: GoalInfo[] = [];
    for (const ref of refs.length ? refs : ['tango']) {
      const g = resolveGoal(ref);
      if (!goals.some((x) => x.id === g.id)) goals.push(g);
    }
    s.goals = goals;
  }

  const pool = (s: Session, g: GoalInfo, type: CardType): Pool => {
    const k = `${g.id}|${type}`;
    let p = s.pools.get(k);
    if (!p) s.pools.set(k, (p = { queue: [], archive: [], lap: 0, dead: false }));
    return p;
  };

  /** Asks the next source that has more for this goal and kind. False when all have run out. */
  async function refill(s: Session, g: GoalInfo, type: CardType): Promise<boolean> {
    for (const a of serves(type)) {
      const k = `${g.id}|${a.id}`;
      let lane = s.lanes.get(k);
      if (!lane) s.lanes.set(k, (lane = { exhausted: false, pages: 0 }));
      if (lane.exhausted) continue;
      try {
        const res = await a.fetch({ goal: g, cursor: lane.cursor, locale: s.locale, city: s.city, now: now() });
        lane.pages += 1;
        lane.exhausted = res.exhausted || res.cursor === undefined || res.cursor === lane.cursor || lane.pages >= MAX_PAGES_PER_LANE;
        lane.cursor = res.cursor;
        for (const raw of res.items) {
          if (!(a.types as readonly CardType[]).includes(raw.type)) continue;
          const item = guardItem({ ...raw, goal: g.ref });
          if (!item) continue;
          const fp = fingerprint(item);
          if (s.seen.has(item.key) || s.seen.has(fp)) continue;
          s.seen.add(item.key);
          s.seen.add(fp);
          pool(s, g, item.type).queue.push({ item, lap: 0 });
        }
      } catch {
        // A source that throws is treated as finished. The feed goes on without it.
        lane.exhausted = true;
      }
      return true;
    }
    return false;
  }

  /** The next card of this kind for this goal, or null when the goal has none at all. */
  async function take(s: Session, g: GoalInfo, type: CardType): Promise<Queued | null> {
    const p = pool(s, g, type);
    for (let guard = 0; guard < 80 && !p.dead; guard++) {
      const q = p.queue.shift();
      if (q) {
        if (q.lap === 0) p.archive.push(q.item);
        p.last = q.item.key;
        return q;
      }
      if (await refill(s, g, type)) continue;
      if (!p.archive.length) {
        p.dead = true;
        break;
      }
      // Every source has run out: the cards come back, in a new order, as revisits.
      p.lap += 1;
      const order = s.rng.shuffle(p.archive);
      if (order.length > 1 && order[0].key === p.last) order.push(order.shift() as ContentItem);
      p.queue = order.map((item, n) => ({ item: revisit(item, p.lap, n), lap: p.lap }));
    }
    return null;
  }

  /** Lessons already known for a goal (shown or waiting), for spotlights and dividers. */
  async function lessons(s: Session, g: GoalInfo): Promise<ContentItem[]> {
    const p = pool(s, g, 'lesson');
    if (!p.archive.length && !p.queue.length && !p.dead) await refill(s, g, 'lesson');
    return [...p.archive, ...p.queue.filter((q) => q.lap === 0).map((q) => q.item)];
  }

  const bump = (s: Session, k: string) => {
    const n = s.counts.get(k) ?? 0;
    s.counts.set(k, n + 1);
    return n;
  };

  /** Cards the engine writes itself: they never run out. */
  async function moment(s: Session, g: GoalInfo, type: CardType): Promise<{ item: ContentItem; next?: GoalInfo } | null> {
    const base = { source: 'engine', type, goal: g.ref, takeaways: [] as string[] };
    if (type === 'nudge') {
      const n = bump(s, `nudge|${g.id}`);
      const m = g.catalog ? MILESTONES[g.catalog] : { done: 1, total: 3, milestone: `Three small steps toward: ${g.name}`, unit: 'small steps' };
      const left = Math.max(1, m.total - m.done);
      const tails = ['You are closer than it feels.', 'One small step this week keeps it moving.', 'Every card you scroll is pointing the same way.'];
      return {
        item: { ...base, key: `nudge:${g.id}:${n}`, title: `${left} ${m.unit} away from your next milestone`, body: `${m.milestone}. ${tails[n % tails.length]}`, meta: 'From your plan', kicker: 'Your progress', planTitle: `One small step toward: ${g.name}`, progress: { done: m.done, total: m.total, milestone: m.milestone } },
      };
    }
    if (type === 'recap') {
      const n = bump(s, `recap|${g.id}`);
      const item: ContentItem = { ...base, key: `recap:${g.id}:${n}`, title: n ? 'Still on track' : 'Your week so far', body: `Every card you scrolled was about your goals. ${g.name} is getting closer.`, meta: 'Recap', kicker: 'Recap', planTitle: `Pick one small step toward: ${g.name}` };
      // Pure encouragement, so the AI may word it for this goal. Asked for in the background; used once it is here.
      const ai = opts.text?.copy(g, item, s.locale, s.copyBudget > 0);
      if (ai?.asked) s.copyBudget -= 1;
      return { item: ai?.text ? { ...item, title: ai.text.title, body: ai.text.body } : item };
    }
    if (type === 'future') {
      const n = bump(s, `future|${g.id}`);
      return {
        item: { ...base, key: `future:${g.id}:${n}`, title: 'You in 2027', body: `${g.name}. This is where the scrolling is taking you.`, meta: 'Future you', kicker: 'You in 2027', planTitle: `One small step toward: ${g.name}` },
      };
    }
    if (type === 'creator') {
      const known = await lessons(s, g);
      const creators = [...new Set(known.map((l) => l.creator).filter((c): c is string => !!c))];
      if (!creators.length) return null;
      const n = bump(s, `creator|${g.id}`);
      const creator = creators[n % creators.length];
      const theirs = known.filter((l) => l.creator === creator);
      const from = theirs.length >= 3 ? theirs : known;
      const clips = [0, 1, 2].map((k) => from[(n + k) % from.length]).map((l, k) => ({ title: l.title, minutes: l.minutes ?? 4 + k * 2 }));
      return {
        item: { ...base, key: `creator:${g.id}:${n}`, title: `${creator}, 3 best beginner clips`, body: `A teacher we picked for your goal, ${g.name}. Embeds only, so the creator keeps the views.`, meta: 'Creator spotlight', kicker: 'Creator spotlight', planTitle: `Watch a clip from ${creator}`, takeaways: clips.map((c) => c.title), creator, clips },
      };
    }
    if (type === 'adjacent') {
      const others = s.goals.filter((x) => x.id !== g.id);
      const pickFrom = others.length ? others : (g.catalog ? NEIGHBORS[g.catalog] : (['calm', 'read', 'run'] as CatalogKey[])).map(resolveGoal).filter((x) => x.id !== g.id);
      const n = bump(s, `adjacent|${g.id}`);
      const next = pickFrom[n % pickFrom.length];
      const known = await lessons(s, next);
      if (!known.length) return null;
      const first = known[n % known.length];
      const clips = [0, 1].map((k) => known[(n + k) % known.length]).map((l, k) => ({ title: l.title, minutes: l.minutes ?? 3 + k * 2 }));
      return {
        next,
        item: { ...base, key: `adjacent:${g.id}:${next.id}:${n}`, title: `Next up: ${next.name}`, body: first.title, meta: `${first.creator ?? 'YouTube'} · YouTube`, kicker: 'More from your goals', planTitle: `Watch: ${first.title}`, takeaways: clips.map((c) => c.title), creator: first.creator, clips, next: next.ref },
      };
    }
    return null;
  }

  async function nextCard(s: Session): Promise<EngineCard> {
    const types = ALL_TYPES.filter((t) => s.weights[t] > 0);
    const total = types.reduce((sum, t) => sum + s.weights[t], 0);
    // A little seeded noise so two stretches never line up the same way.
    const score = new Map<CardType, number>();
    for (const t of types) {
      // Capped, so a kind with nothing to show cannot bank credit forever.
      s.typeCredit[t] = Math.min(total, (s.typeCredit[t] ?? 0) + s.weights[t]);
      score.set(t, s.typeCredit[t] + s.rng.next() * 0.4);
    }
    for (const g of s.goals) s.goalCredit.set(g.id, (s.goalCredit.get(g.id) ?? 0) + 1);
    const byScore = [...types].sort((a, b) => (score.get(b) as number) - (score.get(a) as number));
    const byCredit = [...s.goals].sort((a, b) => (s.goalCredit.get(b.id) as number) - (s.goalCredit.get(a.id) as number));

    // Pass 0: a different kind and a different goal than the last card.
    // Pass 1: a different kind. Pass 2: whatever there is.
    for (let pass = 0; pass < 3; pass++) {
      for (const type of byScore) {
        if (pass < 2 && type === s.lastType && byScore.length > 1) continue;
        for (const g of byCredit) {
          if (pass === 0 && g.id === s.lastGoal && byCredit.length > 1) continue;
          const got = SOURCE_TYPES.includes(type)
            ? await take(s, g, type).then((q) => (q ? { item: q.item, lap: q.lap, next: undefined as GoalInfo | undefined } : null))
            : await moment(s, g, type).then((m) => (m ? { ...m, lap: 0 } : null));
          if (!got) continue;
          s.typeCredit[type] -= total;
          s.goalCredit.set(g.id, (s.goalCredit.get(g.id) as number) - s.goals.length);
          s.lastType = type;
          s.lastGoal = g.id;
          return emit(s, got.item, g, got.lap, got.next);
        }
      }
    }
    // Only reachable when every kind is switched off: still never an empty page.
    const g = byCredit[0];
    const n = bump(s, `keep|${g.id}`);
    return emit(s, { key: `keep:${g.id}:${n}`, source: 'engine', type: 'recap', goal: g.ref, title: 'Keep going', body: `${g.name} is getting closer.`, meta: 'Recap', kicker: 'Recap', planTitle: `Pick one small step toward: ${g.name}`, takeaways: [] }, g, 0);
  }

  function emit(s: Session, item: ContentItem, g: GoalInfo, lap: number, next?: GoalInfo): EngineCard {
    const base = s.salt ? `${item.key}~${s.salt}` : item.key;
    let id = base;
    for (let n = 2; s.emitted.has(id); n++) id = `${base}~${n}`;
    s.emitted.add(id);
    const card: EngineCard = { ...item, id, index: s.pos, goalInfo: g, lap };
    if (next) card.nextInfo = next;
    s.pos += 1;
    return card;
  }

  return {
    adapters,
    page(req) {
      const limit = Math.max(1, Math.min(60, Math.floor(req.limit ?? 12)));
      const city = resolveCity(req.city);
      const sig = [city.id, city.label, req.locale === 'es' ? 'es' : 'en', req.local === false ? 'nolocal' : 'local', (req.only ?? []).join('+')].join('|');
      const at = decodeCursor(req.cursor);
      let s = at ? sessions.get(at.sessionId) : undefined;
      if (s && s.sig !== sig) s = undefined;
      const pageKey = `${at?.pos ?? 0}:${limit}`;
      if (s && at) {
        // The same cursor asked twice gives the same page.
        const again = s.pages.get(pageKey);
        if (again) return again;
        if (at.pos !== s.planned) s = undefined;
      }
      if (!s) s = open(req, sig, at?.pos ?? 0, req.cursor !== undefined);
      const session = s;
      session.planned += limit;
      const run = session.chain.then(async () => {
        setGoals(session, req.goals);
        session.copyBudget = AI_COPY_PER_PAGE;
        const items: EngineCard[] = [];
        while (items.length < limit) items.push(await nextCard(session));
        return { items, nextCursor: encodeCursor(session.id, session.pos) };
      });
      session.chain = run.catch(() => undefined);
      session.pages.set(pageKey, run);
      if (session.pages.size > 4) session.pages.delete(session.pages.keys().next().value as string);
      return run;
    },
  };
}
