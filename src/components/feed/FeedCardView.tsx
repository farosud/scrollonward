import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { memo, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { ActionRail } from '@/src/components/feed/ActionRail';
import { MiniMap } from '@/src/components/feed/MiniMap';
import {
  Avatar,
  CORAL,
  CREAM,
  HelpsPill,
  MINT,
  PillButton,
  PressableScale,
  Scrim,
  TYPE_BG,
  TYPE_META,
} from '@/src/components/feed/ui';
import { GOAL_SHORT, GOAL_TINT, stayLabel, type FeedItem } from '@/src/data/feed';
import { getGoal } from '@/src/data/goals';
import { placeFacts, placeNearLabel } from '@/src/domain';
import { colors, fonts } from '@/src/theme/colors';

export type FeedStats = { saved: number; planned: number; done: number };

type Props = {
  item: FeedItem;
  index: number;
  height: number;
  /** Space taken by the status bar and the chip bar at the top. */
  topInset: number;
  scrollY: SharedValue<number>;
  /** True while this card is the one on screen. */
  active: boolean;
  saved: boolean;
  planned: boolean;
  didIt: boolean;
  showFutureYou: boolean;
  inBoard: boolean;
  stats: FeedStats;
  onSave: (item: FeedItem) => void;
  onPlan: (item: FeedItem) => void;
  onPlanSheet: (item: FeedItem) => void;
  onDidIt: (item: FeedItem) => void;
  onLess: (item: FeedItem) => void;
  onOpen: (item: FeedItem) => void;
  onStay: (item: FeedItem) => void;
  onMix: () => void;
  onAddNext: (item: FeedItem) => void;
  onToast: (message: string) => void;
};

const PHOTO_TYPES = ['lesson', 'creator', 'future', 'event'];

// On the web each card is a mandatory snap stop, so one swipe is one card.
const WEB_SNAP =
  Platform.OS === 'web'
    ? ({ scrollSnapAlign: 'start', scrollSnapStop: 'always' } as unknown as ViewStyle)
    : null;

/* ------------------------------------------------------------------ */
/* Small animated pieces                                               */
/* ------------------------------------------------------------------ */

/** The play button on video cards, with a slow ripple while on screen. */
function PlayButton({ active, onPress, label }: { active: boolean; onPress: () => void; label: string }) {
  const ripple = useSharedValue(0);
  useEffect(() => {
    if (active) {
      ripple.set(0);
      ripple.set(withDelay(
        500,
        withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1, false),
      ));
    } else {
      cancelAnimation(ripple);
      ripple.set(0);
    }
    return () => cancelAnimation(ripple);
  }, [active, ripple]);
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: (1 - ripple.value) * 0.5,
    transform: [{ scale: 1 + ripple.value * 0.55 }],
  }));
  return (
    <View style={styles.playWrap}>
      <Animated.View style={[styles.playRipple, rippleStyle]} />
      <PressableScale onPress={onPress} accessibilityLabel={label} style={styles.play} scaleTo={0.9}>
        <Ionicons name="play" size={30} color={colors.white} style={{ marginLeft: 4 }} />
      </PressableScale>
    </View>
  );
}

/** A thin line at the bottom of video cards that fills while the card is on screen. */
function PlaybackLine({ active }: { active: boolean }) {
  const p = useSharedValue(0);
  useEffect(() => {
    if (active) {
      p.set(0);
      p.set(withTiming(1, { duration: 14000, easing: Easing.linear }));
    } else {
      cancelAnimation(p);
      p.set(withTiming(0, { duration: 200 }));
    }
    return () => cancelAnimation(p);
  }, [active, p]);
  const fill = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return (
    <View style={styles.playback}>
      <Animated.View style={[styles.playbackFill, fill]} />
    </View>
  );
}

/** Warm string lights for event cards. They twinkle gently while on screen. */
function StringLights({ top, active }: { top: number; active: boolean }) {
  const t = useSharedValue(0.5);
  useEffect(() => {
    if (active) {
      t.set(withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.quad) }), -1, true));
    } else {
      cancelAnimation(t);
      t.set(withTiming(0.5, { duration: 200 }));
    }
    return () => cancelAnimation(t);
  }, [active, t]);
  const a = useAnimatedStyle(() => ({ opacity: 0.5 + t.value * 0.5 }));
  const b = useAnimatedStyle(() => ({ opacity: 1 - t.value * 0.5 }));
  const lights = [
    { left: '4%', y: 4 },
    { left: '21%', y: 20 },
    { left: '38%', y: 29 },
    { left: '56%', y: 30 },
    { left: '73%', y: 21 },
    { left: '90%', y: 6 },
  ] as const;
  return (
    <View style={[styles.lights, { top }]}>
      {[a, b].map((style, group) => (
        <Animated.View key={group} style={[StyleSheet.absoluteFill, style]}>
          {lights
            .filter((_, i) => i % 2 === group)
            .map((l) => (
              <View key={l.left} style={[styles.light, { left: l.left, top: l.y }]} />
            ))}
        </Animated.View>
      ))}
    </View>
  );
}

/** Milestone bar on progress cards. Fills when the card comes into view. */
function ProgressBar({ done, total, active }: { done: number; total: number; active: boolean }) {
  const p = useSharedValue(0);
  const target = total > 0 ? done / total : 0;
  useEffect(() => {
    if (active) {
      p.set(0);
      p.set(withDelay(180, withTiming(target, { duration: 900, easing: Easing.out(Easing.cubic) })));
    }
  }, [active, p, target]);
  const fill = useAnimatedStyle(() => ({ width: `${Math.max(p.value, 0.03) * 100}%` }));
  return (
    <View
      style={styles.progressTrack}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: done }}
    >
      <Animated.View style={[styles.progressFill, fill]} />
      {Array.from({ length: Math.max(0, total - 1) }, (_, i) => (
        <View key={i} style={[styles.progressTick, { left: `${((i + 1) / total) * 100}%` }]} />
      ))}
    </View>
  );
}

/** Sideways tip carousel (mockup 17). Swipe, tap a card or tap a dot. */
function TipCarousel({ item, height, compact }: { item: FeedItem; height: number; compact?: boolean }) {
  const tips = item.tipDetails ?? [];
  const ref = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [idx, setIdx] = useState(0);
  const go = (n: number) => {
    const next = ((n % tips.length) + tips.length) % tips.length;
    ref.current?.scrollTo({ x: next * width, animated: true });
    setIdx(next);
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const n = Math.round(e.nativeEvent.contentOffset.x / width);
    if (n !== idx && n >= 0 && n < tips.length) setIdx(n);
  };
  const left = tips.length - 1 - idx;

  return (
    <View>
      <View style={styles.tipHead}>
        <View style={{ flexShrink: 1 }}>
          <HelpsPill label={`Helps: ${item.goalName ?? getGoal(item.goal).title}`} />
        </View>
        <Text style={styles.tipCount}>
          {idx + 1} / {tips.length}
        </Text>
      </View>
      <View style={{ height, marginTop: 14 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <ScrollView
            ref={ref}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={32}
            accessibilityLabel="Beginner tips, swipe sideways"
          >
            {tips.map((t, i) => (
              <Pressable
                key={t.title}
                onPress={() => go(i + 1)}
                accessibilityRole="button"
                accessibilityLabel={`Tip ${i + 1} of ${tips.length}: ${t.title} ${t.detail}`}
                accessibilityHint="Shows the next tip"
                style={{ width, height, paddingRight: 2 }}
              >
                <View style={styles.tipCard}>
                  <Text style={styles.tipKicker}>BEGINNER TIP</Text>
                  <Text style={[styles.tipTitle, compact && { fontSize: 21, lineHeight: 25 }]}>{t.title}</Text>
                  <Text style={styles.tipDetail}>{t.detail}</Text>
                  <Text style={styles.tipFrom}>From {item.creator}, summarized</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>
      <View style={styles.dots}>
        {tips.map((t, i) => (
          <Pressable
            key={t.title}
            onPress={() => go(i)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Go to tip ${i + 1}`}
            accessibilityState={{ selected: i === idx }}
          >
            <View style={[styles.dot, i === idx && styles.dotOn]} />
          </Pressable>
        ))}
      </View>
      <View style={styles.hintRow}>
        <Text style={styles.hint}>
          {left > 0
            ? `Swipe sideways for ${left} more ${left === 1 ? 'tip' : 'tips'}`
            : 'That is all three. Pick one to try this week.'}
        </Text>
        {left > 0 ? <Ionicons name="arrow-forward" size={14} color="rgba(255,255,255,0.7)" /> : null}
      </View>
    </View>
  );
}

function Kicker({ item, tint }: { item: FeedItem; tint?: string }) {
  return (
    <View style={styles.kickerRow}>
      <Ionicons name={TYPE_META[item.type].icon} size={13} color={tint ?? 'rgba(255,255,255,0.8)'} />
      <Text style={[styles.kicker, tint ? { color: tint } : null]}>{item.kicker.toUpperCase()}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* The card                                                            */
/* ------------------------------------------------------------------ */

function FeedCardViewBase({
  item,
  index,
  height,
  topInset,
  scrollY,
  active,
  saved,
  planned,
  didIt,
  showFutureYou,
  inBoard,
  stats,
  onSave,
  onPlan,
  onPlanSheet,
  onDidIt,
  onLess,
  onOpen,
  onStay,
  onMix,
  onAddNext,
  onToast,
}: Props) {
  const g = getGoal(item.goal);
  const type = item.type;
  const photo = PHOTO_TYPES.includes(type);
  const art = item.thumb ? { uri: item.thumb } : item.img;
  const img = type === 'future' && !showFutureYou ? g.img : art;
  const helps = `Helps: ${item.goalName ?? g.title}`;
  const roomy = height >= 640;
  // Small phones: trim secondary lines so nothing spills over.
  const compact = height < 560;

  // Parallax: the picture moves a little slower than the card, and the words
  // settle into place as the card arrives.
  const mediaStyle = useAnimatedStyle(() => {
    const d = height > 0 ? (scrollY.value - index * height) / height : 0;
    const c = Math.max(-1, Math.min(1, d));
    return { transform: [{ translateY: c * height * 0.1 }, { scale: 1.12 }] };
  });
  const contentStyle = useAnimatedStyle(() => {
    const d = height > 0 ? (scrollY.value - index * height) / height : 0;
    const c = Math.max(-1, Math.min(1, d));
    return {
      opacity: 1 - Math.min(1, Math.abs(c) * 1.2),
      transform: [{ translateY: -c * 44 }],
    };
  });

  // Double tap anywhere on the card to save it, with a heart in the middle.
  const lastTap = useRef(0);
  const burst = useSharedValue(0);
  const burstStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, burst.value * 1.6),
    transform: [{ scale: 0.35 + burst.value * 0.75 }, { rotate: `${(1 - burst.value) * -14}deg` }],
  }));
  const onTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      burst.set(0);
      burst.set(withSequence(
        withSpring(1, { damping: 8, stiffness: 220, mass: 0.6 }),
        withDelay(320, withTiming(0, { duration: 240, easing: Easing.in(Easing.quad) })),
      ));
      if (!saved) onSave(item);
    } else {
      lastTap.current = now;
    }
  };

  const planCta = (label: string) =>
    planned ? (
      <PillButton label="In your plan" icon="checkmark" variant="done" />
    ) : (
      <PillButton
        label={label}
        icon="bookmark-outline"
        onPress={() => onPlanSheet(item)}
        accessibilityLabel={`${label}: ${item.title}`}
      />
    );

  const meta = <Text style={styles.meta}>{item.meta} · keep scrolling</Text>;

  let body: React.ReactNode = null;

  if (type === 'lesson') {
    body = (
      <>
        <HelpsPill label={helps} />
        <Pressable
          onPress={() => onOpen(item)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.title}`}
        >
          <Text style={styles.title}>{item.title}</Text>
        </Pressable>
        <Text style={styles.body}>{item.body}</Text>
        <View style={styles.creatorRow}>
          <Avatar handle={item.creator ?? '@s'} />
          <Text style={styles.creatorMeta} numberOfLines={2}>
            {item.meta}
          </Text>
        </View>
      </>
    );
  } else if (type === 'creator') {
    body = (
      <>
        <View style={styles.spotlight}>
          <Avatar handle={item.creator ?? '@s'} size={46} />
          <View style={{ flex: 1 }}>
            <Kicker item={item} tint={colors.warm} />
            <Text style={styles.handle}>{item.creator}</Text>
          </View>
        </View>
        <Text style={[styles.title, { marginTop: 12 }]}>3 best beginner clips</Text>
        <Text style={styles.body} numberOfLines={compact ? 2 : undefined}>
          {item.body}
        </Text>
        <View style={styles.clips}>
          {(item.clips ?? []).map((c, i) => (
            <PressableScale
              key={`${c.title}-${i}`}
              onPress={() => onOpen(item)}
              accessibilityLabel={`Clip ${i + 1}: ${c.title}, ${c.minutes} minutes`}
              style={[styles.clip, compact && { height: 78 }]}
            >
              <Image source={c.img} style={StyleSheet.absoluteFill} contentFit="cover" />
              <Scrim style={StyleSheet.absoluteFill} stops={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.7)']} />
              <Ionicons name="play" size={13} color={colors.white} style={styles.clipPlay} />
              <View style={styles.clipCopy}>
                <Text style={styles.clipText} numberOfLines={2}>
                  {c.title}
                </Text>
              </View>
            </PressableScale>
          ))}
        </View>
        <View style={{ marginTop: 12 }}>
          <HelpsPill label={helps} />
        </View>
      </>
    );
  } else if (type === 'future') {
    body = (
      <>
        <View style={styles.futureTag}>
          <Ionicons name="sparkles" size={13} color={colors.ink} />
          <Text style={styles.futureTagText}>YOU IN 2027</Text>
        </View>
        <Text style={[styles.title, styles.titleBig]}>{g.title}.</Text>
        <Text style={styles.body}>This is where the scrolling is taking you.</Text>
        <View style={{ marginTop: 12 }}>
          <HelpsPill label={helps} />
        </View>
        {meta}
      </>
    );
  } else if (type === 'event') {
    const e = item.event;
    body = (
      <>
        <View style={styles.eventHead}>
          <View style={styles.dateTile}>
            <Text style={styles.dateDay}>{e?.day}</Text>
            <Text style={styles.dateTime}>{e?.time}</Text>
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <HelpsPill label={item.kicker} />
            <View style={styles.priceRow}>
              <Ionicons name="ticket-outline" size={13} color="rgba(255,255,255,0.85)" />
              <Text style={styles.priceText}>{e?.price} (demo)</Text>
            </View>
          </View>
        </View>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.body}>
          {e?.when} · {e?.where}. {e?.note}.
        </Text>
        <View style={styles.ctaRow}>
          {planCta('Save to my plan')}
          <PillButton label="Details" variant="ghost" onPress={() => onOpen(item)} />
        </View>
        <Text style={styles.fine}>{helps} · example event, listed by a local organizer</Text>
      </>
    );
  } else if (type === 'school') {
    const p = item.place;
    // Distance and rating show only when the source gave them (live places may have neither).
    const facts = placeFacts(p);
    body = (
      <>
        <MiniMap
          active={active}
          label={placeNearLabel(p)}
          style={[styles.map, { maxHeight: roomy ? 300 : 190 }, compact && { minHeight: 84 }]}
        />
        <View style={{ marginTop: 14 }}>
          <HelpsPill label={helps} />
        </View>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.body}>
          {p?.what} {p?.when} · {p?.perk}
        </Text>
        <View style={styles.placeFacts}>
          {facts.rating ? (
            <>
              <Ionicons name="star" size={13} color={colors.warm} />
              <Text style={[styles.placeFact, { marginRight: 8 }]}>{facts.rating}</Text>
            </>
          ) : null}
          <Ionicons name="location-outline" size={13} color="rgba(255,255,255,0.8)" />
          <Text style={[styles.placeFact, { flexShrink: 1 }]} numberOfLines={1}>
            {p?.where}
          </Text>
        </View>
        <View style={styles.ctaRow}>
          {planCta('Save to my plan')}
          <PillButton
            label="Directions"
            icon="navigate-outline"
            variant="ghost"
            onPress={() => onToast('Directions open in your maps app (demo)')}
          />
        </View>
        {compact ? null : (
          <Text style={styles.fine}>
            {p?.provider === 'google'
              ? 'Listing from Google Maps.'
              : 'Example listing. Place data comes from a places provider, shown with its attribution.'}
          </Text>
        )}
      </>
    );
  } else if (type === 'tidbit') {
    body = (
      <>
        <View style={[styles.paper, roomy && { minHeight: Math.round(height * 0.34) }]}>
          <View style={styles.paperHead}>
            <Text style={styles.paperKicker}>{item.kicker.toUpperCase()}</Text>
            <Ionicons name="bulb-outline" size={18} color="#b98a52" />
          </View>
          <Text
            style={[
              styles.paperText,
              roomy && item.body.length < 110 && { fontSize: 27, lineHeight: 34 },
              !roomy && { fontSize: 20, lineHeight: 26 },
            ]}
          >
            {item.body}
          </Text>
          <View style={{ flex: 1 }} />
          <View style={styles.paperSource}>
            <Text style={styles.paperSourceText}>{item.source}</Text>
            <Ionicons name="open-outline" size={13} color="#9a7446" />
          </View>
        </View>
        <View style={{ marginTop: 16 }}>
          <HelpsPill label={helps} />
        </View>
        <Text style={styles.meta}>Small facts, big picture · keep scrolling</Text>
      </>
    );
  } else if (type === 'tip') {
    body = (
      <>
        <TipCarousel item={item} compact={compact} height={Math.max(212, Math.min(300, height * 0.38))} />
        {meta}
      </>
    );
  } else if (type === 'nudge') {
    const pr = item.progress ?? { done: 0, total: 1, milestone: '' };
    body = (
      <>
        <Kicker item={item} tint={MINT} />
        <View style={styles.bigNumRow}>
          <Text style={styles.bigNum}>{pr.done}</Text>
          <Text style={styles.bigNumOf}>of {pr.total}</Text>
        </View>
        <ProgressBar done={pr.done} total={pr.total} active={active} />
        <Text style={[styles.title, { marginTop: 18 }]}>{item.title}</Text>
        <Text style={styles.body}>{item.body}</Text>
        <View style={{ marginTop: 12 }}>
          <HelpsPill label={helps} />
        </View>
        <View style={styles.ctaRow}>
          {planned ? (
            <PillButton label="In your plan" icon="checkmark" variant="done" />
          ) : (
            <PillButton
              label="Add to this week"
              icon="add"
              onPress={() => onPlan(item)}
              accessibilityLabel={`Add a small step for ${g.title} to this week`}
            />
          )}
        </View>
      </>
    );
  } else if (type === 'recap') {
    const tiles: [string, number][] = [
      ['Saved', stats.saved],
      ['In plan', stats.planned],
      ['Done', stats.done],
    ];
    body = (
      <>
        <Kicker item={item} tint="#f3c98b" />
        <Text style={[styles.title, styles.titleBig]}>{item.title}</Text>
        <View style={styles.stats}>
          {tiles.map(([label, n]) => (
            <View key={label} style={styles.stat}>
              <Text style={styles.statNum}>{n}</Text>
              <Text style={styles.statLabel}>{label}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.body, styles.bodySerif]}>{item.body}</Text>
        <View style={{ marginTop: 14 }}>
          <HelpsPill label={helps} />
        </View>
        <Text style={styles.meta}>No daily total, no streak to protect · keep scrolling</Text>
      </>
    );
  } else {
    const nextGoal = getGoal(item.next ?? item.goal);
    const clips = item.clips ?? [];
    body = (
      <>
        <Text style={styles.adjKicker}>MORE FROM YOUR GOALS</Text>
        <Text style={styles.adjTitle}>
          Next up: <Text style={styles.adjTitleEm}>{nextGoal.title}</Text>
        </Text>
        <View style={[styles.adjImages, { height: roomy ? 170 : compact ? 64 : 120 }]}>
          <View style={styles.adjBig}>
            <Image source={clips[0]?.img ?? item.img} style={StyleSheet.absoluteFill} contentFit="cover" />
            <View style={styles.pairs}>
              <Text style={styles.pairsText} numberOfLines={1}>
                Pairs with {GOAL_SHORT[item.goal]}
              </Text>
            </View>
          </View>
          <View style={styles.adjSmall}>
            <Image
              source={clips[1]?.img ?? nextGoal.fy ?? item.img}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          </View>
        </View>
        <View style={{ marginTop: 16 }}>
          <HelpsPill label={`Helps: ${nextGoal.title}`} />
        </View>
        <Text style={[styles.title, { fontSize: compact ? 20 : 23, lineHeight: compact ? 24 : 27 }]}>{item.body}</Text>
        {compact ? null : <Text style={styles.meta}>{item.meta} · keep scrolling</Text>}
        <View style={[styles.ctaRow, { flexWrap: 'wrap' }]}>
          <PillButton label={`Stay on ${stayLabel(item.goal)}`} onPress={() => onStay(item)} />
          <PillButton label="Mix my goals" icon="shuffle" variant="ghost" onPress={onMix} />
          {!inBoard && item.next ? (
            <PillButton label="Add to board" icon="add" variant="warm" onPress={() => onAddNext(item)} />
          ) : null}
        </View>
      </>
    );
  }

  return (
    <Pressable
      onPress={onTap}
      accessible={false}
      focusable={false}
      style={[styles.card, { height, backgroundColor: TYPE_BG[type] }, WEB_SNAP]}
    >
      {photo ? (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, mediaStyle]}>
            <Image source={img} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
          </Animated.View>
          <View style={[StyleSheet.absoluteFill, styles.flatScrim]} />
          {type === 'event' ? (
            <Scrim
              style={StyleSheet.absoluteFill}
              stops={['rgba(27,15,46,0.82)', 'rgba(27,15,46,0.25) 38%', 'rgba(27,15,46,0.2) 50%']}
            />
          ) : null}
          <Scrim
            style={[styles.bottomScrim, type === 'creator' && { height: '82%' }]}
            stops={
              type === 'event'
                ? ['rgba(20,10,36,0)', 'rgba(20,10,36,0.7) 38%', 'rgba(14,7,26,0.96)']
                : ['rgba(0,0,0,0)', 'rgba(0,0,0,0.46) 46%', 'rgba(0,0,0,0.86)']
            }
          />
        </>
      ) : (
        <Scrim
          style={StyleSheet.absoluteFill}
          direction="160deg"
          stops={[`${GOAL_TINT[item.goal]}55`, `${TYPE_BG[type]}00 46%`, 'rgba(0,0,0,0.28)']}
        />
      )}
      <Scrim style={styles.topScrim} stops={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)']} />

      {type === 'event' ? <StringLights top={topInset + 2} active={active} /> : null}

      {/* The column itself lets touches through (reanimated drops box-none on
          the web), only the words inside it are animated. */}
      <View
        style={[
          styles.column,
          { top: topInset + (type === 'event' ? 44 : 8) },
          type === 'tidbit' || type === 'tip' ? styles.columnCenter : null,
        ]}
      >
        <Animated.View style={[type === 'school' ? styles.columnFill : styles.columnFit, contentStyle]}>
          {body}
        </Animated.View>
      </View>

      {type === 'lesson' ? (
        <PlayButton active={active} onPress={() => onOpen(item)} label={`Play ${item.title}`} />
      ) : null}

      <ActionRail
        title={item.title}
        saved={saved}
        planned={planned}
        didIt={didIt}
        onSave={() => onSave(item)}
        onPlan={() => (type === 'event' || type === 'school' ? onPlanSheet(item) : onPlan(item))}
        onDidIt={() => onDidIt(item)}
        onLess={() => onLess(item)}
      />

      {type === 'lesson' ? <PlaybackLine active={active} /> : null}

      <View style={styles.burstWrap}>
        <Animated.View style={burstStyle}>
          <Ionicons name="heart" size={112} color={CORAL} />
        </Animated.View>
      </View>
    </Pressable>
  );
}

export const FeedCardView = memo(FeedCardViewBase);

const styles = StyleSheet.create({
  card: {
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
    cursor: 'auto',
  },
  flatScrim: { backgroundColor: 'rgba(0,0,0,0.08)', pointerEvents: 'none' },
  topScrim: { position: 'absolute', left: 0, right: 0, top: 0, height: 170 },
  bottomScrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '64%' },
  column: {
    position: 'absolute',
    left: 16,
    right: 80,
    bottom: 24,
    maxWidth: 540,
    justifyContent: 'flex-end',
    pointerEvents: 'box-none',
  },
  columnCenter: { justifyContent: 'center' },
  columnFit: { flexShrink: 1 },
  columnFill: { flex: 1, justifyContent: 'flex-end' },

  playWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '34%',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'box-none',
  },
  play: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(255,255,255,0.26)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playRipple: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.8)',
    pointerEvents: 'none',
  },
  playback: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.16)',
    pointerEvents: 'none',
  },
  playbackFill: { height: 3, backgroundColor: colors.warm, borderRadius: 2 },

  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kicker: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 11.5,
    fontFamily: fonts.sansBold,
    letterSpacing: 1.1,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 27,
    lineHeight: 31,
    letterSpacing: -0.2,
    color: colors.white,
    marginTop: 10,
  },
  titleBig: { fontSize: 32, lineHeight: 36 },
  body: {
    fontFamily: fonts.sans,
    fontSize: 15,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 8,
    lineHeight: 21,
  },
  bodySerif: { fontFamily: fonts.serif, fontSize: 18, lineHeight: 25, marginTop: 14 },
  meta: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 12.5,
    marginTop: 12,
    fontFamily: fonts.sans,
  },
  fine: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 12,
    fontFamily: fonts.sans,
  },
  creatorRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 12 },
  creatorMeta: {
    flex: 1,
    color: 'rgba(255,255,255,0.82)',
    fontSize: 13,
    fontFamily: fonts.sans,
  },
  ctaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 14 },

  spotlight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  handle: { color: colors.white, fontFamily: fonts.sansSemi, fontSize: 16, marginTop: 2 },
  clips: { flexDirection: 'row', gap: 8, marginTop: 14 },
  clip: {
    flex: 1,
    height: 104,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#222',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'flex-end',
  },
  clipPlay: { position: 'absolute', right: 8, top: 8 },
  clipText: {
    color: colors.white,
    fontFamily: fonts.sansSemi,
    fontSize: 11,
    lineHeight: 14,
  },
  clipCopy: { padding: 8 },

  futureTag: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.warm,
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  futureTagText: {
    color: colors.ink,
    fontSize: 11,
    fontFamily: fonts.sansBold,
    letterSpacing: 0.9,
  },

  lights: { position: 'absolute', left: 0, right: 0, height: 60, pointerEvents: 'none' },
  light: {
    position: 'absolute',
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#f6cf7d',
    boxShadow: '0px 0px 14px 3px rgba(246,207,125,0.55)',
  },
  eventHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dateTile: {
    width: 62,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: CREAM,
    alignItems: 'center',
    paddingBottom: 7,
  },
  dateDay: {
    alignSelf: 'stretch',
    textAlign: 'center',
    backgroundColor: '#e8473f',
    color: colors.white,
    fontFamily: fonts.sansBold,
    fontSize: 11,
    letterSpacing: 1.2,
    paddingVertical: 4,
  },
  dateTime: { fontFamily: fonts.serif, fontSize: 19, color: colors.ink, marginTop: 5 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 2 },
  priceText: { color: 'rgba(255,255,255,0.85)', fontFamily: fonts.sans, fontSize: 12.5 },

  map: { flexGrow: 1, flexShrink: 1, minHeight: 130 },
  placeFacts: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8 },
  placeFact: { color: 'rgba(255,255,255,0.85)', fontFamily: fonts.sans, fontSize: 13 },

  paper: {
    backgroundColor: '#f3e7d3',
    borderRadius: 24,
    padding: 20,
    boxShadow: '0px 14px 30px rgba(0,0,0,0.28)',
  },
  paperHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  paperKicker: {
    color: '#9a6a3a',
    fontFamily: fonts.sansBold,
    fontSize: 11.5,
    letterSpacing: 1.2,
  },
  paperText: {
    color: '#2a2018',
    fontFamily: fonts.serif,
    fontSize: 23,
    lineHeight: 30,
    marginTop: 8,
  },
  paperSource: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
  paperSourceText: { color: '#9a7446', fontFamily: fonts.sans, fontSize: 12.5 },

  tipHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  tipCount: { color: 'rgba(255,255,255,0.7)', fontFamily: fonts.sansMedium, fontSize: 13 },
  tipCard: {
    flex: 1,
    backgroundColor: CREAM,
    borderRadius: 24,
    padding: 20,
  },
  tipKicker: { color: '#8a5a00', fontFamily: fonts.sansBold, fontSize: 11.5, letterSpacing: 1.2 },
  tipTitle: {
    color: '#2a2018',
    fontFamily: fonts.serif,
    fontSize: 25,
    lineHeight: 29,
    marginTop: 8,
  },
  tipDetail: {
    flex: 1,
    color: '#5b5046',
    fontFamily: fonts.sans,
    fontSize: 14.5,
    lineHeight: 21,
    marginTop: 10,
  },
  tipFrom: { color: '#9a7446', fontFamily: fonts.sans, fontSize: 12 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7, marginTop: 14 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.32)' },
  dotOn: { width: 20, backgroundColor: colors.white },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
  hint: { color: 'rgba(255,255,255,0.72)', fontFamily: fonts.sans, fontSize: 13.5, flexShrink: 1 },

  bigNumRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 6 },
  bigNum: { color: colors.white, fontFamily: fonts.serif, fontSize: 68, lineHeight: 74 },
  bigNumOf: { color: 'rgba(255,255,255,0.75)', fontFamily: fonts.serif, fontSize: 24 },
  progressTrack: {
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    overflow: 'hidden',
    marginTop: 6,
  },
  progressFill: { height: 12, borderRadius: 6, backgroundColor: MINT },
  progressTick: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    backgroundColor: 'rgba(31,59,46,0.55)',
  },

  stats: { flexDirection: 'row', gap: 8, marginTop: 16 },
  stat: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: 'center',
  },
  statNum: { color: colors.white, fontFamily: fonts.serif, fontSize: 28 },
  statLabel: { color: 'rgba(255,255,255,0.75)', fontFamily: fonts.sansMedium, fontSize: 12, marginTop: 2 },

  adjKicker: {
    color: 'rgba(255,255,255,0.62)',
    fontFamily: fonts.sansBold,
    fontSize: 12,
    letterSpacing: 1.4,
  },
  adjTitle: { color: colors.white, fontFamily: fonts.serif, fontSize: 29, lineHeight: 34, marginTop: 6 },
  adjTitleEm: { fontFamily: fonts.serifItalic, fontStyle: 'italic' },
  adjImages: { flexDirection: 'row', gap: 10, marginTop: 16 },
  adjBig: {
    flex: 1,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#26273f',
    justifyContent: 'flex-end',
  },
  adjSmall: { width: 78, borderRadius: 20, overflow: 'hidden', backgroundColor: '#26273f' },
  pairs: {
    alignSelf: 'flex-start',
    margin: 10,
    backgroundColor: colors.white,
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 6,
    maxWidth: '90%',
  },
  pairsText: { fontFamily: fonts.sansSemi, fontSize: 12, color: colors.ink },

  burstWrap: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
});
