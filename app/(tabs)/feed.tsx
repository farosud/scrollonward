import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type FlatList,
  type LayoutChangeEvent,
  type ViewStyle,
  type ScrollViewInstance,
} from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardDetailSheet } from '@/src/components/feed/CardDetailSheet';
import { FeedCardView } from '@/src/components/feed/FeedCardView';
import { FeedToast } from '@/src/components/feed/FeedToast';
import { PlanSheet } from '@/src/components/feed/PlanSheet';
import { PressableScale } from '@/src/components/feed/ui';
import { PlusGate } from '@/src/components/paywall/PlusGate';
import { DEFAULT_GOALS, GOAL_SHORT, STRETCH, type FeedItem } from '@/src/data/feed';
import { GOALS, getGoal } from '@/src/data/goals';
import { useEngineFeed } from '@/src/engine/useEngineFeed';
import { firstTime, track } from '@/src/services/analytics/track';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId } from '@/src/types';

type Filter = 'all' | GoalId;

const FIRST_BATCH = STRETCH;

// Web: CSS scroll snapping on the list's scroll container. Each card is a
// mandatory stop (see FeedCardView), so the feed pages one card at a time.
const WEB_LIST =
  Platform.OS === 'web'
    ? ({ scrollSnapType: 'y mandatory', overscrollBehaviorY: 'contain' } as unknown as ViewStyle)
    : null;

function isGoalId(v: unknown): v is GoalId {
  return typeof v === 'string' && GOALS.some((g) => g.id === v);
}

function goalsFor(filter: Filter, goals: GoalId[]) {
  return filter === 'all' ? goals : [filter];
}

/** What every card event says about the card: its kind and its goal. Never its text. */
function cardProps(item: FeedItem) {
  return { card_kind: item.type, goal_id: item.goal, surface: 'feed' } as const;
}

export default function FeedScreen() {
  const app = useApp();
  // The endless scroll is part of Plus. A locked tab runs none of the feed below: no paging, no requests.
  if (!app.can('feed')) return <PlusGate feature="feed" tone="dark" />;
  return <Feed />;
}

function Feed() {
  const insets = useSafeAreaInsets();
  const app = useApp();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ goal?: string; t?: string }>();

  const goals = useMemo<GoalId[]>(
    () => (app.goalIds.length ? app.goalIds : DEFAULT_GOALS),
    [app.goalIds],
  );
  const local = app.localCards;

  /* ---------------- filter ---------------- */

  const [picked, setPicked] = useState<Filter>('all');
  // Explore can send people here with ?goal=tango.
  const paramKey = params.goal ? `${params.goal}:${params.t ?? ''}` : '';
  const [seenParam, setSeenParam] = useState('');
  if (paramKey !== seenParam) {
    setSeenParam(paramKey);
    if (isGoalId(params.goal)) setPicked(params.goal);
  }
  const filter: Filter = picked !== 'all' && !goals.includes(picked) ? 'all' : picked;

  /* ---------------- the endless list ---------------- */

  // Pages come from the content engine through the services registry. Never
  // capped: whenever the end gets close, the next cursor is asked for.
  const feedGoals = useMemo(() => goalsFor(filter, goals), [filter, goals]);
  const { items, epoch, loadMore } = useEngineFeed({
    goals: feedGoals,
    scope: filter,
    local,
    city: app.city,
    locale: app.language === 'Spanish' ? 'es' : 'en',
    pageSize: FIRST_BATCH,
  });

  /* ---------------- sizing and paging ---------------- */

  const [detail, setDetail] = useState<FeedItem | null>(null);
  const [planFor, setPlanFor] = useState<FeedItem | null>(null);
  const [cardH, setCardH] = useState(0);
  const [activeState, setActiveState] = useState({ epoch: 0, index: 0 });
  const activeIndex = activeState.epoch === epoch ? activeState.index : 0;

  // The latest values, for callbacks that must not be re-created.
  const live = useRef({ count: items.length, epoch, cardH, sheetOpen: false, loadMore });
  useEffect(() => {
    live.current = {
      count: items.length,
      epoch,
      cardH,
      sheetOpen: !!detail || !!planFor,
      loadMore,
    };
  });

  const listRef = useRef<FlatList<FeedItem>>(null);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  /** The card on screen right now, straight from the scroll position. */
  const currentIndex = useCallback(() => {
    const h = live.current.cardH;
    return h > 0 ? Math.max(0, Math.round(scrollY.get() / h)) : 0;
  }, [scrollY]);

  // Cards fill exactly the space the list gets: the window minus the tab bar
  // (and whatever safe areas the tab bar covers). Measured, not guessed.
  const pinned = useRef(0);
  const onBoxLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const h = Math.round(e.nativeEvent.layout.height);
      if (h <= 0 || Math.abs(live.current.cardH - h) < 1) return;
      // Remember the card on screen so a resize or rotation keeps it there.
      pinned.current = currentIndex();
      setCardH(h);
    },
    [currentIndex],
  );
  useEffect(() => {
    if (cardH > 0 && pinned.current > 0) {
      listRef.current?.scrollToOffset({ offset: pinned.current * cardH, animated: false });
    }
  }, [cardH]);

  const onIndex = useCallback((index: number) => {
    const l = live.current;
    setActiveState((s) => (s.epoch === l.epoch && s.index === index ? s : { epoch: l.epoch, index }));
    // Never capped: whenever the end gets close, another stretch is added.
    if (index >= l.count - 5) l.loadMore();
  }, []);
  useAnimatedReaction(
    () => (cardH > 0 ? Math.max(0, Math.round(scrollY.value / cardH)) : 0),
    (index, prev) => {
      if (index !== prev) scheduleOnRN(onIndex, index);
    },
    [cardH, onIndex],
  );

  // The list remounts at the top when the feed starts over.
  useEffect(() => {
    scrollY.set(0);
  }, [epoch, scrollY]);

  // Analytics: a card counts as seen once per run of the app, when it becomes the card
  // on screen. Not per render and not per scroll event: `firstTime` remembers the id.
  const onScreen = focused && cardH > 0 ? items[activeIndex] : undefined;
  useEffect(() => {
    if (!onScreen || !firstTime(`feed_card_seen:${onScreen.id}`)) return;
    track('feed_card_seen', { card_kind: onScreen.type, goal_id: onScreen.goal, position: activeIndex });
  }, [onScreen, activeIndex]);

  const goTo = useCallback((index: number) => {
    const l = live.current;
    if (l.cardH <= 0) return;
    const next = Math.max(0, Math.min(l.count - 1, index));
    listRef.current?.scrollToOffset({ offset: next * l.cardH, animated: true });
  }, []);

  // Web: arrow keys, page keys and j / k move one card at a time.
  useEffect(() => {
    if (Platform.OS !== 'web' || !focused) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      if (live.current.sheetOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      const dir =
        e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === 'j'
          ? 1
          : e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'k'
            ? -1
            : 0;
      if (!dir) return;
      e.preventDefault();
      goTo(currentIndex() + dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focused, goTo, currentIndex]);

  // Web: a mouse wheel notch or a trackpad swipe moves exactly one card. CSS
  // snapping alone sends a single notch back to where it started.
  useEffect(() => {
    if (Platform.OS !== 'web' || cardH <= 0) return;
    const node = listRef.current?.getScrollableNode?.() as HTMLElement | undefined;
    if (!node || typeof node.addEventListener !== 'function') return;
    let locked = false;
    let lockedAt = 0;
    let lastAbs = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      // Leave pinch zoom and sideways carousels alone.
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      const abs = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 32 : 1);
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => {
        locked = false;
        lastAbs = 0;
      }, 140);
      const now = Date.now();
      // During trackpad inertia a new push shows up as deltas growing again.
      const fresh = locked && now - lockedAt > 380 && abs > 24 && abs > lastAbs * 1.6;
      lastAbs = abs;
      if (abs < 4 || (locked && !fresh)) return;
      locked = true;
      lockedAt = now;
      const h = live.current.cardH;
      if (h > 0) goTo(Math.round(node.scrollTop / h) + (e.deltaY > 0 ? 1 : -1));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', onWheel);
      if (idle) clearTimeout(idle);
    };
  }, [cardH, epoch, goTo]);

  /* ---------------- actions ---------------- */

  const appRef = useRef(app);
  useEffect(() => {
    appRef.current = app;
  });

  const onSave = useCallback((item: FeedItem) => {
    const a = appRef.current;
    const was = a.isSaved(item.id);
    a.toggleSave({
      id: item.id,
      title: item.type === 'tidbit' ? item.body : item.title,
      goal: item.goal,
      img: item.img,
      type: item.type,
    });
    track(was ? 'card_unsaved' : 'card_saved', cardProps(item));
    a.showToast(was ? 'Removed from saved' : `Saved. Helps: ${item.goalName ?? getGoal(item.goal).title}`);
  }, []);

  const addToPlan = useCallback((item: FeedItem) => {
    const a = appRef.current;
    if (a.inPlan(item.id)) {
      a.showToast("Already in this week's plan");
      return;
    }
    a.addToPlan({
      id: item.id,
      title: item.planTitle,
      goal: item.type === 'adjacent' && item.next ? item.next : item.goal,
      done: false,
    });
    track('card_planned', cardProps(item));
    a.showToast("Added to this week's plan");
  }, []);

  const onPlanSheet = useCallback((item: FeedItem) => {
    if (appRef.current.inPlan(item.id)) {
      appRef.current.showToast("Already in this week's plan");
      return;
    }
    setPlanFor(item);
  }, []);

  const onDidIt = useCallback((item: FeedItem) => {
    const a = appRef.current;
    if (a.didIt[item.id]) {
      a.showToast('Already marked as done. Nice work.');
      return;
    }
    a.markDidIt(item.id);
    // "Did it" is the feed's positive signal: there is no like button.
    track('card_liked', cardProps(item));
    a.showToast('Nice. Marked as done.');
  }, []);

  const onLess = useCallback(
    (item: FeedItem) => {
      appRef.current.markLess(item.id);
      track('card_less', cardProps(item));
      appRef.current.showToast('Got it. Showing less like this.');
      goTo(item.index + 1);
    },
    [goTo],
  );

  const changeFilter = useCallback((next: Filter) => {
    setPicked(next);
  }, []);

  const onStay = useCallback(
    (item: FeedItem) => {
      changeFilter(item.goal);
      appRef.current.showToast(`Staying on ${GOAL_SHORT[item.goal].toLowerCase()}. It never runs out.`);
    },
    [changeFilter],
  );

  const onMix = useCallback(() => {
    changeFilter('all');
    appRef.current.showToast('Mixing all your goals');
  }, [changeFilter]);

  const onAddNext = useCallback((item: FeedItem) => {
    if (!item.next) return;
    appRef.current.addGoal(item.next);
    appRef.current.showToast(`${getGoal(item.next).title} added to your board`);
  }, []);

  const onToast = useCallback((message: string) => appRef.current.showToast(message), []);
  const onOpen = useCallback((item: FeedItem) => setDetail(item), []);

  /* ---------------- render ---------------- */

  // Keep the selected goal chip in view (for example after arriving from Explore).
  const chipsRef = useRef<ScrollViewInstance>(null);
  const chipX = useRef<Partial<Record<GoalId, number>>>({});
  useEffect(() => {
    const t = setTimeout(() => {
      const x = filter === 'all' ? 0 : (chipX.current[filter] ?? 0);
      chipsRef.current?.scrollTo({ x: Math.max(0, x - 60), animated: true });
    }, 60);
    return () => clearTimeout(t);
  }, [filter]);

  const topInset = insets.top + 54;
  const stats = useMemo(
    () => ({
      saved: app.saved.length,
      planned: app.planItems.length,
      done: Object.keys(app.didIt).length,
    }),
    [app.saved, app.planItems, app.didIt],
  );
  const savedIds = useMemo(() => new Set(app.saved.map((s) => s.id)), [app.saved]);
  const planIds = useMemo(() => new Set(app.planItems.map((p) => p.id)), [app.planItems]);
  const showFutureYou = app.futureYouReady && app.futureYouOn;

  const renderItem = useCallback(
    ({ item, index }: { item: FeedItem; index: number }) => (
      <FeedCardView
        item={item}
        index={index}
        height={cardH}
        topInset={topInset}
        scrollY={scrollY}
        active={focused && index === activeIndex}
        saved={savedIds.has(item.id)}
        planned={planIds.has(item.id)}
        didIt={!!app.didIt[item.id]}
        showFutureYou={showFutureYou}
        inBoard={item.next ? app.goalIds.includes(item.next) : true}
        stats={stats}
        onSave={onSave}
        onPlan={addToPlan}
        onPlanSheet={onPlanSheet}
        onDidIt={onDidIt}
        onLess={onLess}
        onOpen={onOpen}
        onStay={onStay}
        onMix={onMix}
        onAddNext={onAddNext}
        onToast={onToast}
      />
    ),
    [
      cardH,
      topInset,
      scrollY,
      focused,
      activeIndex,
      savedIds,
      planIds,
      app.didIt,
      app.goalIds,
      showFutureYou,
      stats,
      onSave,
      addToPlan,
      onPlanSheet,
      onDidIt,
      onLess,
      onOpen,
      onStay,
      onMix,
      onAddNext,
      onToast,
    ],
  );

  const getItemLayout = useCallback(
    (_: unknown, index: number) => ({ length: cardH, offset: cardH * index, index }),
    [cardH],
  );

  // The infinity mark breathes each time a new card lands.
  const beat = useSharedValue(1);
  useEffect(() => {
    if (activeIndex > 0) {
      beat.set(withSequence(
        withTiming(1.28, { duration: 140 }),
        withSpring(1, { damping: 7, stiffness: 200, mass: 0.6 }),
      ));
    }
  }, [activeIndex, beat]);
  const beatStyle = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }] }));

  return (
    <View style={styles.screen}>
      <View style={styles.box} onLayout={onBoxLayout}>
        {cardH > 0 ? (
          <Animated.View key={epoch} entering={FadeIn.duration(260)} style={styles.box}>
            <Animated.FlatList
              ref={listRef}
              data={items}
              keyExtractor={(c) => c.id}
              renderItem={renderItem}
              getItemLayout={getItemLayout}
              style={[styles.list, WEB_LIST]}
              // Native paging: one card per swipe, exactly one card tall.
              pagingEnabled={Platform.OS !== 'web'}
              snapToInterval={cardH}
              snapToAlignment="start"
              decelerationRate="fast"
              disableIntervalMomentum
              showsVerticalScrollIndicator={false}
              overScrollMode="never"
              scrollsToTop={false}
              onScroll={onScroll}
              scrollEventThrottle={16}
              onEndReached={loadMore}
              onEndReachedThreshold={3}
              initialNumToRender={2}
              maxToRenderPerBatch={3}
              windowSize={5}
            />
          </Animated.View>
        ) : null}
      </View>

      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <ScrollView
          ref={chipsRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={styles.chips}
          accessibilityRole="tablist"
        >
          <FeedChip label="For you" on={filter === 'all'} onPress={() => changeFilter('all')} a11y="Show all my goals" />
          {goals.map((g) => (
            <View
              key={g}
              onLayout={(e) => {
                chipX.current[g] = e.nativeEvent.layout.x;
              }}
            >
              <FeedChip
                label={GOAL_SHORT[g]}
                on={filter === g}
                onPress={() => changeFilter(g)}
                a11y={`Show only ${getGoal(g).title}`}
              />
            </View>
          ))}
        </ScrollView>
        <View
          style={styles.endless}
          accessible
          accessibilityRole="text"
          accessibilityLabel="Endless feed. No daily total."
        >
          <Animated.View style={beatStyle}>
            <Ionicons name="infinite" size={19} color={colors.white} />
          </Animated.View>
          <Text style={styles.endlessText}>endless</Text>
        </View>
      </View>

      <PlanSheet
        item={planFor}
        onClose={() => setPlanFor(null)}
        onAdd={(item, remind) => {
          addToPlan(item);
          setPlanFor(null);
          if (remind) app.showToast("Added to this week's plan, reminder on");
        }}
      />
      <CardDetailSheet
        item={detail}
        saved={detail ? savedIds.has(detail.id) : false}
        planned={detail ? planIds.has(detail.id) : false}
        onClose={() => setDetail(null)}
        onSave={onSave}
        onPlan={(item) => {
          addToPlan(item);
          setDetail(null);
        }}
      />
      <FeedToast message={app.toast} top={insets.top + 56} tone="light" />
    </View>
  );
}

function FeedChip({
  label,
  on,
  onPress,
  a11y,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  a11y: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={a11y}
      accessibilityState={{ selected: on }}
      style={[styles.chip, on && styles.chipOn]}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.black },
  box: { flex: 1 },
  list: { flex: 1 },
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  chipScroll: { flex: 1 },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 14,
    paddingRight: 10,
  },
  chip: {
    height: 36,
    paddingHorizontal: 15,
    borderRadius: 99,
    backgroundColor: 'rgba(40,40,44,0.5)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.white, borderColor: colors.white },
  chipText: {
    color: colors.white,
    fontSize: 14,
    fontFamily: fonts.sansSemi,
  },
  chipTextOn: { color: colors.ink },
  endless: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingLeft: 6,
    paddingRight: 14,
    flexShrink: 0,
  },
  endlessText: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 13.5,
    fontFamily: fonts.sansMedium,
  },
});
