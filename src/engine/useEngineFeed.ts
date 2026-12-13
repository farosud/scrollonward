/** The Feed screen's list: pages from the content service, appended for as long as the user scrolls. */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { FeedItem } from '@/src/data/feed';
import { getServices } from '@/src/services/registry';

type State = {
  /** Bumped whenever the feed starts over, so the list remounts at the top. */
  epoch: number;
  /** Everything but the goals: a change here starts the feed over. */
  scope: string;
  goalsKey: string;
  items: FeedItem[];
  cursor?: string;
};

export type EngineFeedInput = { goals: string[]; scope: string; local: boolean; city: string; locale: string; pageSize: number };

export function useEngineFeed(input: EngineFeedInput): { items: FeedItem[]; epoch: number; loadMore: () => void } {
  const goalsKey = input.goals.join(',');
  const scope = `${input.scope}|${input.local}|${input.city}|${input.locale}`;
  const [state, setState] = useState<State>({ epoch: 0, scope, goalsKey, items: [] });

  if (state.scope !== scope || state.goalsKey !== goalsKey) {
    const onlyAdded = state.goalsKey.split(',').every((g) => input.goals.includes(g));
    // A goal was added to the board: keep the place, new cards pick it up.
    if (state.scope === scope && onlyAdded) setState({ ...state, goalsKey });
    else setState({ epoch: state.epoch + 1, scope, goalsKey, items: [] });
  }

  const live = useRef({ state, input });
  useEffect(() => {
    live.current = { state, input };
  });
  const loading = useRef(-1);

  const loadMore = useCallback(() => {
    const { state: s, input: i } = live.current;
    if (loading.current === s.epoch) return;
    loading.current = s.epoch;
    getServices()
      .content.feedPage({ goalIds: i.goals, cursor: s.cursor, limit: i.pageSize, local: i.local, city: i.city, locale: i.locale })
      .then((page) => {
        setState((f) => {
          // An answer for a feed that has since started over is dropped.
          if (f.epoch !== s.epoch) return f;
          const have = new Set(f.items.map((c) => c.id));
          const fresh = page.items.filter((c) => !have.has(c.id)).map((c, k) => ({ ...c, index: f.items.length + k }));
          return { ...f, items: f.items.concat(fresh), cursor: page.nextCursor };
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (loading.current === s.epoch) loading.current = -1;
      });
  }, []);

  // A fresh feed asks for its first page by itself.
  const empty = state.items.length === 0;
  useEffect(() => {
    if (empty) loadMore();
  }, [empty, state.epoch, loadMore]);

  return { items: state.items, epoch: state.epoch, loadMore };
}
