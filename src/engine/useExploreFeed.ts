/**
 * The Explore screen's list: pages of browsable cards from the content service,
 * for the user's goals, appended as they scroll. Unlike the feed it has an end:
 * Explore shows each thing once and never brings a card back as a "revisit".
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { FeedItem } from '@/src/data/feed';
import type { CardType } from '@/src/domain';
import { getServices } from '@/src/services/registry';

export type ExploreFeedInput = {
  /** The user's goals, or the one picked in the goal filter. */
  goals: string[];
  /** The card kinds of the open tab. */
  only: CardType[];
  local: boolean;
  city: string;
  locale: string;
  pageSize: number;
};

export type ExploreFeed = {
  items: FeedItem[];
  /** Bumped whenever the list starts over (another kind, goal, city or language). */
  epoch: number;
  /** loading: a page is on its way. error: the last page failed, and `loadMore` asks for it again. */
  status: 'loading' | 'ready' | 'error';
  /** True once the sources have nothing new for these goals. */
  ended: boolean;
  loadMore: () => void;
};

type State = { epoch: number; scope: string; goalsKey: string; items: FeedItem[]; status: ExploreFeed['status']; ended: boolean };

/** One list being paged. Replaced when the list starts over, so late answers for the old one are dropped. */
type Run = { epoch: number; cursor?: string; seen: Set<string>; busy: boolean };

/** A load keeps asking until it has this share of a page of new cards, or the sources run out. */
const WORTH_SHOWING = 0.5;
const MAX_ROUNDS = 4;

/**
 * What makes two cards the same thing to browse: a tidbit is its sentence and a
 * tip carousel its tips (many share the title "3 beginner tips"), anything else its title.
 */
export function browseKey(item: FeedItem): string {
  const words = item.type === 'tidbit' ? item.body : item.type === 'tip' && item.tips?.length ? [...item.tips].sort().join('/') : item.title;
  return `${item.type}|${item.goalRef ?? item.goal}|${words.trim().toLowerCase()}`;
}

export function useExploreFeed(input: ExploreFeedInput): ExploreFeed {
  const goalsKey = input.goals.join(',');
  const scope = `${input.only.join('+')}|${input.local}|${input.city}|${input.locale}`;
  const [state, setState] = useState<State>({ epoch: 0, scope, goalsKey, items: [], status: 'loading', ended: false });

  if (state.scope !== scope || state.goalsKey !== goalsKey) {
    const onlyAdded = state.goalsKey.split(',').every((g) => input.goals.includes(g));
    // A goal was added while browsing: keep what is on screen, the next pages bring its cards.
    if (state.scope === scope && onlyAdded && state.items.length) setState({ ...state, goalsKey, ended: false });
    else setState({ epoch: state.epoch + 1, scope, goalsKey, items: [], status: 'loading', ended: false });
  }

  const live = useRef({ input, ended: state.ended });
  useEffect(() => {
    live.current = { input, ended: state.ended };
  });
  const run = useRef<Run | null>(null);

  const loadMore = useCallback(() => {
    const r = run.current;
    const { input: i, ended } = live.current;
    if (!r || r.busy || ended) return;
    r.busy = true;
    const current = () => run.current === r;
    setState((f) => (f.epoch === r.epoch && f.status !== 'loading' ? { ...f, status: 'loading' } : f));

    (async () => {
      let got = 0;
      let dry = false;
      for (let round = 0; round < MAX_ROUNDS && !dry && got < i.pageSize * WORTH_SHOWING; round++) {
        const page = await getServices().content.feedPage({ goalIds: i.goals, cursor: r.cursor, limit: i.pageSize, local: i.local, city: i.city, locale: i.locale, only: i.only });
        if (!current()) return;
        r.cursor = page.nextCursor;
        const fresh = page.items.filter((c) => {
          // The engine fills a page no matter what: cards that came back, or of another kind, are not for browsing.
          if (c.revisit || !i.only.includes(c.type)) return false;
          const key = browseKey(c);
          if (r.seen.has(key) || r.seen.has(`id:${c.id}`)) return false;
          r.seen.add(key).add(`id:${c.id}`);
          return true;
        });
        // A whole page with nothing new: the sources have run out.
        dry = fresh.length === 0;
        got += fresh.length;
        if (fresh.length) setState((f) => (f.epoch === r.epoch ? { ...f, items: f.items.concat(fresh.map((c, k) => ({ ...c, index: f.items.length + k }))) } : f));
      }
      setState((f) => (f.epoch === r.epoch ? { ...f, status: 'ready', ended: dry } : f));
    })()
      .catch(() => {
        if (current()) setState((f) => (f.epoch === r.epoch ? { ...f, status: 'error' } : f));
      })
      .finally(() => {
        r.busy = false;
      });
  }, []);

  // A list that starts over asks for its first page by itself.
  useEffect(() => {
    run.current = { epoch: state.epoch, seen: new Set(), busy: false };
    loadMore();
  }, [state.epoch, loadMore]);

  return { items: state.items, epoch: state.epoch, status: state.status, ended: state.ended, loadMore };
}
