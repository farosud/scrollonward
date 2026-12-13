import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardDetailSheet } from '@/src/components/feed/CardDetailSheet';
import { FeedToast } from '@/src/components/feed/FeedToast';
import { MiniMap } from '@/src/components/feed/MiniMap';
import {
  CREAM,
  HelpsPill,
  PressableScale,
  Scrim,
  TYPE_META,
  type IconName,
} from '@/src/components/feed/ui';
import {
  DEFAULT_GOALS,
  EXPLORE_CATEGORIES,
  EXPLORE_TYPES,
  GOAL_SHORT,
  GOAL_TINT,
  searchText,
  type ExploreCategory,
  type FeedItem,
} from '@/src/data/feed';
import { GOALS, getGoal } from '@/src/data/goals';
import { placeNearLabel } from '@/src/domain';
import { useExploreFeed } from '@/src/engine/useExploreFeed';
import { track } from '@/src/services/analytics/track';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId } from '@/src/types';

const GAP = 6;
const MAX_WIDTH = 760;
/** Cards asked for at a time. One round of the mosaic pattern holds 20. */
const PAGE_SIZE = 24;
/** How close to the bottom (px) the next page is asked for. */
const LOAD_AHEAD = 700;

const CATEGORY_ICON: Record<ExploreCategory, IconName> = {
  all: 'grid-outline',
  lessons: 'play',
  tidbits: 'bulb-outline',
  tips: 'sparkles-outline',
  places: 'location-outline',
  events: 'calendar-outline',
  creators: 'person-circle-outline',
};

const WEB_SNAP_X =
  Platform.OS === 'web' ? ({ scrollSnapType: 'x mandatory' } as unknown as ViewStyle) : null;
// The search pill draws its own focus ring, so the browser outline is hidden.
const WEB_NO_OUTLINE =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;
const WEB_SNAP_ITEM =
  Platform.OS === 'web' ? ({ scrollSnapAlign: 'start' } as unknown as ViewStyle) : null;

type TileSize = 'big' | 'tall' | 'small';

/* ------------------------------------------------------------------ */
/* Tiles                                                               */
/* ------------------------------------------------------------------ */

function Tile({
  item,
  width,
  height,
  size,
  onOpen,
}: {
  item: FeedItem;
  width: number;
  height: number;
  size: TileSize;
  onOpen: (item: FeedItem) => void;
}) {
  const g = getGoal(item.goal);
  const big = size !== 'small';
  const goalName = item.goalName ?? g.title;
  const label = `${TYPE_META[item.type].label}: ${item.type === 'tidbit' ? item.body : item.title}. Helps ${goalName}`;

  let inner: React.ReactNode;
  if (item.type === 'tidbit' || item.type === 'tip') {
    const text = item.type === 'tidbit' ? item.body : (item.tipDetails?.[0]?.title ?? item.title);
    inner = (
      <View style={[styles.paperTile, item.type === 'tip' && { backgroundColor: CREAM }]}>
        <Text style={styles.paperKicker} numberOfLines={1}>
          {item.kicker.toUpperCase()}
        </Text>
        <Text
          style={[styles.paperText, big && styles.paperTextBig]}
          numberOfLines={size === 'small' ? 4 : size === 'tall' ? 9 : 7}
        >
          {text}
        </Text>
      </View>
    );
  } else if (item.type === 'school') {
    inner = (
      <>
        <MiniMap compact={!big} style={styles.mapTile} label={big ? placeNearLabel(item.place) : undefined} />
        <View style={styles.mapCaption}>
          <Text style={[styles.mapCaptionText, big && { fontSize: 14 }]} numberOfLines={big ? 2 : 1}>
            {item.title}
          </Text>
          {big ? (
            <Text style={styles.mapCaptionSub} numberOfLines={1}>
              {item.place?.what}, {item.place?.when}
            </Text>
          ) : null}
        </View>
      </>
    );
  } else {
    inner = (
      <>
        <Image source={item.img} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        <Scrim
          style={StyleSheet.absoluteFill}
          stops={['rgba(0,0,0,0.12)', 'rgba(0,0,0,0.08) 40%', 'rgba(0,0,0,0.82)']}
        />
        <View style={styles.tileCopy}>
          {big ? (
            <View style={{ marginBottom: 8 }}>
              <HelpsPill label={`Helps: ${goalName}`} />
            </View>
          ) : null}
          {item.event ? (
            <Text style={styles.tileWhen} numberOfLines={1}>
              {item.event.day} · {item.event.time}
            </Text>
          ) : null}
          <Text style={[styles.tileTitle, big && styles.tileTitleBig]} numberOfLines={big ? 3 : 2}>
            {item.type === 'creator' ? item.creator : item.title}
          </Text>
        </View>
      </>
    );
  }

  const dark = item.type === 'tidbit' || item.type === 'tip' || item.type === 'school';

  return (
    <PressableScale
      onPress={() => onOpen(item)}
      accessibilityLabel={label}
      accessibilityHint="Opens details"
      scaleTo={0.97}
      style={[styles.tile, { width, height }]}
    >
      {inner}
      <View style={[styles.badge, dark && styles.badgeDark]}>
        <Ionicons name={TYPE_META[item.type].icon} size={big ? 14 : 12} color={colors.white} />
      </View>
      {!big ? <View style={[styles.goalDot, { backgroundColor: GOAL_TINT[item.goal] }]} /> : null}
    </PressableScale>
  );
}

/**
 * The mosaic: rows of three squares, broken up by a big 2 × 2 tile or a tall
 * tile, like the mockup. Items keep their order.
 */
const PATTERN = ['bigLeft', 'row', 'tallRight', 'row', 'bigRight', 'row'] as const;
const PATTERN_SIZE = { bigLeft: 3, bigRight: 3, tallRight: 5, row: 3 } as const;

function Mosaic({
  items,
  width,
  onOpen,
}: {
  items: FeedItem[];
  width: number;
  onOpen: (item: FeedItem) => void;
}) {
  const u = Math.floor((width - GAP * 2) / 3);
  const U2 = u * 2 + GAP;
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let p = 0;

  while (i < items.length) {
    const kind = PATTERN[p % PATTERN.length];
    const need = PATTERN_SIZE[kind];
    const left = items.length - i;
    const chunk = items.slice(i, i + (left >= need ? need : Math.min(3, left)));
    const layout = left >= need ? kind : 'row';
    i += chunk.length;
    p += 1;

    const tile = (it: FeedItem, w: number, h: number, size: TileSize) => (
      <Tile key={it.id} item={it} width={w} height={h} size={size} onOpen={onOpen} />
    );
    let content: React.ReactNode;
    if (layout === 'bigLeft' || layout === 'bigRight') {
      const bigTile = tile(chunk[0], U2, U2, 'big');
      const stack = (
        <View key="stack" style={styles.stack}>
          {tile(chunk[1], u, u, 'small')}
          {tile(chunk[2], u, u, 'small')}
        </View>
      );
      content = layout === 'bigLeft' ? [bigTile, stack] : [stack, bigTile];
    } else if (layout === 'tallRight') {
      content = (
        <>
          <View style={[styles.quad, { width: U2 }]}>
            {chunk.slice(0, 4).map((it) => tile(it, u, u, 'small'))}
          </View>
          {tile(chunk[4], u, U2, 'tall')}
        </>
      );
    } else {
      content = chunk.map((it) => tile(it, u, u, 'small'));
    }

    blocks.push(
      <Animated.View
        key={`b${p}`}
        entering={FadeInDown.delay(Math.min(p - 1, 6) * 55).duration(340)}
        style={styles.block}
      >
        {content}
      </Animated.View>,
    );
  }

  return <View style={{ gap: GAP }}>{blocks}</View>;
}

function FeaturedCard({
  item,
  width,
  onOpen,
}: {
  item: FeedItem;
  width: number;
  onOpen: (item: FeedItem) => void;
}) {
  const goalName = item.goalName ?? getGoal(item.goal).title;
  const isPlace = item.type === 'school';
  return (
    <PressableScale
      onPress={() => onOpen(item)}
      scaleTo={0.97}
      accessibilityLabel={`${item.kicker}: ${item.title}. Helps ${goalName}`}
      accessibilityHint="Opens details"
      style={[styles.featured, { width }, WEB_SNAP_ITEM]}
    >
      {isPlace ? (
        <MiniMap style={styles.mapTile} />
      ) : (
        <Image source={item.img} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      )}
      <Scrim
        style={StyleSheet.absoluteFill}
        stops={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0.1) 35%', 'rgba(0,0,0,0.86)']}
      />
      <View style={styles.featuredTag}>
        <Ionicons name={TYPE_META[item.type].icon} size={12} color={colors.ink} />
        <Text style={styles.featuredTagText}>{item.kicker.toUpperCase()}</Text>
      </View>
      <View style={styles.featuredCopy}>
        <Text style={styles.featuredTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.featuredSub} numberOfLines={1}>
          {item.event
            ? `${item.event.when} · ${item.event.where}`
            : item.place
              ? `${item.place.what}, ${item.place.when}`
              : item.meta}
        </Text>
        <View style={{ marginTop: 9 }}>
          <HelpsPill label={`Helps: ${goalName}`} />
        </View>
      </View>
    </PressableScale>
  );
}

/** Stands in for the mosaic while the first page is on its way: the same grid, empty. */
function MosaicPlaceholder({ width }: { width: number }) {
  const u = Math.floor((width - GAP * 2) / 3);
  return (
    <View style={{ gap: GAP }} accessibilityRole="progressbar" accessibilityLabel="Loading cards">
      {[0, 1].map((row) => (
        <View key={row} style={styles.block}>
          {[0, 1, 2].map((k) => (
            <View key={k} style={[styles.tile, styles.tileLoading, { width: u, height: u }]} />
          ))}
        </View>
      ))}
    </View>
  );
}

function FilterChip({
  label,
  on,
  onPress,
  icon,
  small,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  icon?: IconName;
  small?: boolean;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      style={[styles.chip, small && styles.chipSmall, on && (small ? styles.chipSmallOn : styles.chipOn)]}
    >
      {icon ? <Ionicons name={icon} size={13} color={on ? colors.ink : colors.muted} /> : null}
      <Text
        style={[
          styles.chipText,
          small && styles.chipSmallText,
          on && (small ? styles.chipSmallTextOn : styles.chipTextOn),
        ]}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const app = useApp();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [goal, setGoal] = useState<'all' | GoalId>('all');
  const [category, setCategory] = useState<ExploreCategory>('all');
  const [open, setOpen] = useState<FeedItem | null>(null);
  const [width, setWidth] = useState(0);
  const [focused, setFocused] = useState(false);

  const goals = useMemo<GoalId[]>(
    () => (app.goalIds.length ? app.goalIds : DEFAULT_GOALS),
    [app.goalIds],
  );
  const goalFilter = goal !== 'all' && !goals.includes(goal) ? 'all' : goal;

  // Cards come from the content engine through the services registry, for the goals on the
  // user's board (or the one picked above), a page at a time. Each tab asks for its own kinds.
  const browseGoals = useMemo(() => (goalFilter === 'all' ? goals : [goalFilter]), [goalFilter, goals]);
  const tabTypes = EXPLORE_CATEGORIES.find((c) => c.id === category)?.types ?? [];
  const feed = useExploreFeed({
    goals: browseGoals,
    only: tabTypes.length ? tabTypes : EXPLORE_TYPES,
    // "No local cards" keeps places and events out of the mix. A tab opened on purpose still shows them.
    local: app.localCards || category === 'places' || category === 'events',
    city: app.city,
    locale: app.language === 'Spanish' ? 'es' : 'en',
    pageSize: PAGE_SIZE,
  });
  const pool = feed.items;
  const firstLoad = feed.status === 'loading' && !pool.length;
  const failed = feed.status === 'error';

  const q = query.trim().toLowerCase();
  // Search narrows the cards loaded so far. "Show more" keeps looking further.
  const shown = useMemo(() => {
    const words = q.split(/\s+/).filter(Boolean);
    if (!words.length) return pool;
    return pool.filter((c) => {
      const hay = searchText(c);
      return words.every((w) => hay.includes(w));
    });
  }, [pool, q]);

  const { loadMore } = feed;
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      // After a failed page, asking again is the user's call ("Try again"), not every scroll tick's.
      if (failed) return;
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      if (contentOffset.y + layoutMeasurement.height >= contentSize.height - LOAD_AHEAD) loadMore();
    },
    [loadMore, failed],
  );

  // A few highlights: something happening nearby first, then lessons.
  const featured = useMemo(() => {
    const pick = (t: FeedItem['type']) => pool.find((c) => c.type === t);
    const second = pool.filter((c) => c.type === 'lesson')[1];
    return [pick('event'), pick('lesson'), pick('school'), pick('creator'), second].filter(
      (c): c is FeedItem => !!c,
    );
  }, [pool]);
  const showFeatured = !q && category === 'all' && featured.length > 1;

  const more = GOALS.filter((g) => !goals.includes(g.id)).slice(0, 6);
  const featuredW = Math.min(310, Math.max(220, width * 0.76));
  const filtersOn = !!q || category !== 'all' || goalFilter !== 'all';
  const scope = goalFilter === 'all' ? 'your goals' : `“${getGoal(goalFilter).title}”`;
  // There may be more to come, so the count is a floor until the sources run out.
  const count = `${shown.length}${feed.ended ? '' : '+'}`;
  const one = shown.length === 1 && feed.ended;
  const countLine = firstLoad
    ? `Finding cards for ${scope}`
    : q
      ? `${count} ${one ? 'result' : 'results'} for “${query.trim()}”`
      : `${count} ${one ? 'card' : 'cards'} for ${scope}`;

  const clearAll = () => {
    setQuery('');
    setCategory('all');
    setGoal('all');
  };

  const toggleSave = (item: FeedItem) => {
    const was = app.isSaved(item.id);
    app.toggleSave({
      id: item.id,
      title: item.type === 'tidbit' ? item.body : item.title,
      goal: item.goal,
      img: item.img,
      type: item.type,
    });
    track(was ? 'card_unsaved' : 'card_saved', { card_kind: item.type, goal_id: item.goal, surface: 'explore' });
    app.showToast(was ? 'Removed from saved' : `Saved. Helps: ${getGoal(item.goal).title}`);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        onScroll={onScroll}
        scrollEventThrottle={64}
      >
        <View style={styles.inner} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
          <Animated.View entering={FadeIn.duration(300)} style={styles.pad}>
            <Text style={styles.title} accessibilityRole="header">
              Explore
            </Text>
            <Text style={styles.subtitle}>Browse on purpose. Everything here helps one of your goals.</Text>

            <View style={[styles.search, focused && styles.searchFocused]}>
              <Ionicons name="search" size={18} color={focused ? colors.ink : '#a09a8d'} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder={`Search ${goals
                  .slice(0, 2)
                  .map((g) => GOAL_SHORT[g].toLowerCase())
                  .join(', ')}, places, events`}
                placeholderTextColor="#a09a8d"
                style={[styles.searchInput, WEB_NO_OUTLINE]}
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="none"
                accessibilityLabel="Search lessons, places and events"
              />
              {query ? (
                <PressableScale onPress={() => setQuery('')} accessibilityLabel="Clear search" hitSlop={10}>
                  <Ionicons name="close-circle" size={20} color="#a09a8d" />
                </PressableScale>
              ) : null}
            </View>
          </Animated.View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: 14 }}
            contentContainerStyle={styles.chipRow}
            keyboardShouldPersistTaps="handled"
            accessibilityRole="tablist"
          >
            <FilterChip label="All goals" on={goalFilter === 'all'} onPress={() => setGoal('all')} />
            {goals.map((g) => (
              <FilterChip
                key={g}
                label={GOAL_SHORT[g]}
                on={goalFilter === g}
                onPress={() => setGoal(goalFilter === g ? 'all' : g)}
              />
            ))}
          </ScrollView>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: 8 }}
            contentContainerStyle={styles.chipRow}
            keyboardShouldPersistTaps="handled"
            accessibilityRole="tablist"
          >
            {EXPLORE_CATEGORIES.map((c) => (
              <FilterChip
                key={c.id}
                small
                label={c.label}
                icon={CATEGORY_ICON[c.id]}
                on={category === c.id}
                onPress={() => setCategory(c.id)}
              />
            ))}
          </ScrollView>

          {showFeatured && width > 0 ? (
            <Animated.View key={`f-${goalFilter}`} entering={FadeIn.duration(320)}>
              <View style={[styles.pad, styles.sectionHead]}>
                <Text style={styles.sectionTitle}>Featured for you</Text>
                <Text style={styles.sectionNote}>this week</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={featuredW + 10}
                snapToAlignment="start"
                decelerationRate="fast"
                style={WEB_SNAP_X}
                contentContainerStyle={styles.featuredRow}
              >
                {featured.map((c) => (
                  <FeaturedCard key={c.id} item={c} width={featuredW} onOpen={setOpen} />
                ))}
              </ScrollView>
            </Animated.View>
          ) : null}

          <View style={[styles.pad, styles.sectionHead]}>
            <Text style={styles.sectionTitle}>{q ? 'Results' : 'Browse'}</Text>
            <Text style={styles.sectionNote} accessibilityLiveRegion="polite">
              {countLine}
            </Text>
          </View>

          <View style={styles.pad}>
            {width > 0 && shown.length ? (
              <View key={feed.epoch}>
                <Mosaic items={shown} width={width - 28} onOpen={setOpen} />
              </View>
            ) : null}

            {width > 0 && firstLoad ? <MosaicPlaceholder width={width - 28} /> : null}

            {failed && !pool.length ? (
              <Animated.View entering={FadeIn.duration(260)} style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="cloud-offline-outline" size={30} color={colors.ink} />
                </View>
                <Text style={styles.emptyTitle}>The cards did not load</Text>
                <Text style={styles.emptyBody}>Your goals are safe. Check the connection and try again.</Text>
                <PressableScale onPress={loadMore} accessibilityRole="button" accessibilityLabel="Try again" style={styles.clear}>
                  <Text style={styles.clearText}>Try again</Text>
                </PressableScale>
              </Animated.View>
            ) : null}

            {!shown.length && !firstLoad && !(failed && !pool.length) ? (
              <Animated.View entering={FadeIn.duration(260)} style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="compass-outline" size={30} color={colors.ink} />
                </View>
                <Text style={styles.emptyTitle}>
                  {q ? `Nothing for “${query.trim()}” yet` : 'Nothing here yet'}
                </Text>
                <Text style={styles.emptyBody}>
                  New cards arrive all the time. Try another word, or one of these.
                </Text>
                <View style={styles.suggestions}>
                  {[...goals.slice(0, 3).map((g) => GOAL_SHORT[g]), 'class', 'free'].map((s) => (
                    <FilterChip
                      key={s}
                      label={s}
                      on={false}
                      onPress={() => {
                        setQuery(s.toLowerCase());
                        setCategory('all');
                        setGoal('all');
                      }}
                    />
                  ))}
                </View>
                {filtersOn ? (
                  <PressableScale onPress={clearAll} accessibilityLabel="Clear search and filters" style={styles.clear}>
                    <Text style={styles.clearText}>Clear search and filters</Text>
                  </PressableScale>
                ) : null}
              </Animated.View>
            ) : null}

            {/* The end of the list: more on the way, a way to ask for more, or a calm full stop. */}
            {pool.length ? (
              <View style={styles.more} accessibilityLiveRegion="polite">
                {feed.status === 'loading' ? (
                  <Text style={styles.moreNote}>Loading more cards</Text>
                ) : feed.ended ? (
                  shown.length ? (
                    <Text style={styles.moreNote}>That is everything for now. New cards arrive all the time.</Text>
                  ) : null
                ) : (
                  <>
                    {failed ? <Text style={styles.moreNote}>More cards did not load.</Text> : null}
                    <PressableScale
                      onPress={loadMore}
                      accessibilityRole="button"
                      accessibilityLabel={failed ? 'Try again' : 'Show more cards'}
                      style={styles.moreButton}
                    >
                      <Text style={styles.moreButtonText}>{failed ? 'Try again' : 'Show more'}</Text>
                    </PressableScale>
                  </>
                )}
              </View>
            ) : null}
          </View>

          {!q && more.length ? (
            <View>
              <View style={[styles.pad, styles.sectionHead]}>
                <Text style={styles.sectionTitle}>Goals you might love</Text>
                <Text style={styles.sectionNote}>tap to add</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.featuredRow}
              >
                {more.map((g) => (
                  <PressableScale
                    key={g.id}
                    onPress={() => {
                      app.addGoal(g.id);
                      app.showToast(`${g.title} added to your board`);
                    }}
                    accessibilityLabel={`Add ${g.title} to my board`}
                    style={styles.goalCard}
                  >
                    <Image source={g.img} style={StyleSheet.absoluteFill} contentFit="cover" />
                    <Scrim style={StyleSheet.absoluteFill} stops={['rgba(0,0,0,0.05) 30%', 'rgba(0,0,0,0.8)']} />
                    <View style={styles.goalAdd}>
                      <Ionicons name="add" size={17} color={colors.ink} />
                    </View>
                    <View style={styles.goalCardCopy}>
                      <Text style={styles.goalCardText} numberOfLines={2}>
                        {g.title}
                      </Text>
                    </View>
                  </PressableScale>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <CardDetailSheet
        item={open}
        saved={open ? app.isSaved(open.id) : false}
        planned={open ? app.inPlan(open.id) : false}
        onClose={() => setOpen(null)}
        onSave={toggleSave}
        onPlan={(item) => {
          if (!app.inPlan(item.id)) track('card_planned', { card_kind: item.type, goal_id: item.goal, surface: 'explore' });
          app.addToPlan({ id: item.id, title: item.planTitle, goal: item.goal, done: false });
          app.showToast("Added to this week's plan");
          setOpen(null);
        }}
        onOpenFeed={(item) => {
          setOpen(null);
          router.navigate({
            pathname: '/(tabs)/feed',
            params: { goal: item.goal, t: String(Date.now()) },
          });
        }}
      />
      <FeedToast message={app.toast} bottom={20} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 36 },
  inner: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  pad: { paddingHorizontal: 14 },
  title: {
    fontFamily: fonts.serif,
    fontSize: 32,
    color: colors.ink,
    letterSpacing: -0.3,
    marginTop: 10,
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 14.5,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 2,
  },
  search: {
    height: 50,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingHorizontal: 16,
    marginTop: 14,
    backgroundColor: '#efebe3',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchFocused: { backgroundColor: colors.white, borderColor: colors.ink },
  searchInput: {
    flex: 1,
    height: 46,
    fontSize: 15.5,
    color: colors.ink,
    fontFamily: fonts.sans,
  },
  chipRow: { gap: 7, paddingHorizontal: 14, alignItems: 'center' },
  chip: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 14.5, color: colors.ink },
  chipTextOn: { color: colors.white },
  chipSmall: {
    height: 34,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: 'transparent',
  },
  chipSmallOn: { backgroundColor: colors.softYellow, borderColor: '#f1dfae' },
  chipSmallText: { fontSize: 13.5, color: colors.muted },
  chipSmallTextOn: { color: colors.ink, fontFamily: fonts.sansSemi },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 22,
    marginBottom: 10,
  },
  sectionTitle: { fontFamily: fonts.serif, fontSize: 22, color: colors.ink },
  sectionNote: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted, flexShrink: 1 },

  featuredRow: { gap: 10, paddingHorizontal: 14 },
  featured: {
    height: 216,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#1b1b1d',
    justifyContent: 'flex-end',
  },
  featuredTag: {
    position: 'absolute',
    left: 12,
    top: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  featuredTagText: { fontFamily: fonts.sansBold, fontSize: 10.5, letterSpacing: 0.8, color: colors.ink },
  featuredCopy: { padding: 14 },
  featuredTitle: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 26, color: colors.white },
  featuredSub: { fontFamily: fonts.sans, fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 4 },

  block: { flexDirection: 'row', gap: GAP },
  stack: { gap: GAP },
  quad: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#e9e4d9',
    justifyContent: 'flex-end',
  },
  tileLoading: { opacity: 0.55 },
  tileCopy: { padding: 8 },
  tileTitle: { fontFamily: fonts.sansSemi, fontSize: 11.5, lineHeight: 14.5, color: colors.white },
  tileTitleBig: { fontFamily: fonts.serif, fontSize: 21, lineHeight: 25 },
  tileWhen: {
    fontFamily: fonts.sansBold,
    fontSize: 10,
    letterSpacing: 0.6,
    color: colors.warm,
    marginBottom: 2,
  },
  badge: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(20,20,20,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDark: { backgroundColor: 'rgba(20,20,20,0.78)' },
  goalDot: {
    position: 'absolute',
    left: 8,
    top: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.9)',
    boxSizing: 'content-box',
  },
  paperTile: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    backgroundColor: '#f3e7d3',
    padding: 10,
    paddingTop: 12,
  },
  paperKicker: {
    fontFamily: fonts.sansBold,
    fontSize: 9,
    letterSpacing: 0.9,
    color: '#9a6a3a',
    marginLeft: 12,
    marginRight: 24,
  },
  paperText: { fontFamily: fonts.serif, fontSize: 13, lineHeight: 16.5, color: '#2a2018', marginTop: 4 },
  paperTextBig: { fontSize: 19, lineHeight: 25, marginTop: 8 },
  mapTile: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 0 },
  mapCaption: {
    margin: 6,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  mapCaptionText: { fontFamily: fonts.sansSemi, fontSize: 11, color: colors.ink },
  mapCaptionSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted, marginTop: 1 },

  empty: { alignItems: 'center', paddingVertical: 34, paddingHorizontal: 16 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.softYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.serif,
    fontSize: 23,
    color: colors.ink,
    marginTop: 14,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: fonts.sans,
    fontSize: 14.5,
    lineHeight: 21,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 320,
  },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 7, marginTop: 16 },
  more: { alignItems: 'center', gap: 8, marginTop: 16, minHeight: 40, justifyContent: 'center' },
  moreNote: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted, textAlign: 'center' },
  moreButton: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreButtonText: { fontFamily: fonts.sansMedium, fontSize: 14.5, color: colors.ink },
  clear: { marginTop: 16, paddingVertical: 8, paddingHorizontal: 12 },
  clearText: {
    fontFamily: fonts.sansSemi,
    fontSize: 14.5,
    color: colors.ink,
    textDecorationLine: 'underline',
  },

  goalCard: {
    width: 132,
    height: 160,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#e9e4d9',
    justifyContent: 'flex-end',
  },
  goalAdd: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalCardCopy: { padding: 10 },
  goalCardText: { fontFamily: fonts.sansSemi, fontSize: 13.5, lineHeight: 17, color: colors.white },
});
