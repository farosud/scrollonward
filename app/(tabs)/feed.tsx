import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FeedCardView } from '@/src/components/feed/FeedCardView';
import { Toast } from '@/src/components/ui/primitives';
import { makeCards } from '@/src/data/content';
import { getGoal } from '@/src/data/goals';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { FeedCard, GoalId } from '@/src/types';

const { height: WINDOW_H } = Dimensions.get('window');

export default function FeedScreen() {
  const insets = useSafeAreaInsets();
  const app = useApp();
  const [filter, setFilter] = useState<'all' | GoalId>('all');
  const [count, setCount] = useState(16);
  const countRef = useRef(count);
  useEffect(() => {
    countRef.current = count;
  }, [count]);
  const cardH = WINDOW_H - 64 - Math.max(insets.bottom, 0);

  const goals = useMemo(
    () =>
      (app.goalIds.length
        ? app.goalIds
        : (['tango', 'paris', 'run'] as GoalId[])) as GoalId[],
    [app.goalIds],
  );

  const cards = useMemo(() => {
    const feedGoals = filter === 'all' ? goals : [filter];
    return makeCards(count, feedGoals);
  }, [count, filter, goals]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const h = e.nativeEvent.layoutMeasurement.height || cardH;
    const index = Math.round(y / h);
    if (index >= countRef.current - 4) {
      setCount((c) => c + 12);
    }
  };

  const renderItem = ({ item }: { item: FeedCard }) => (
    <FeedCardView
      card={item}
      height={cardH}
      saved={app.isSaved(item.id)}
      planned={app.inPlan(item.id)}
      didIt={!!app.didIt[item.id]}
      showFutureYou={app.futureYouReady && app.futureYouOn}
      inBoard={item.next ? app.goalIds.includes(item.next) : true}
      onSave={() => {
        app.toggleSave({
          id: item.id,
          title: item.title,
          goal: item.goal,
          img: item.img,
          type: item.type,
        });
        app.showToast(
          app.isSaved(item.id)
            ? 'Removed from saved'
            : `Saved for ${getGoal(item.goal).title.toLowerCase()}`,
        );
      }}
      onPlan={() => {
        if (app.inPlan(item.id)) {
          app.showToast("Already in this week's plan");
          return;
        }
        const title =
          item.type === 'event'
            ? 'Go to Milonga del Viernes, Fri 21:30'
            : item.type === 'school'
              ? 'Take the Thursday beginner class'
              : item.type === 'lesson'
                ? `Watch: ${item.title}`
                : item.title;
        app.addToPlan({ id: item.id, title, goal: item.goal, done: false });
        app.showToast("Added to this week's plan");
      }}
      onDidIt={() => {
        app.markDidIt(item.id);
        app.showToast('Nice. Marked as done.');
      }}
      onLess={() => {
        app.markLess(item.id);
        app.showToast('Got it. Showing less like this.');
      }}
      onStay={() => {
        setFilter(item.goal);
        setCount(16);
      }}
      onMix={() => {
        setFilter('all');
        setCount(16);
      }}
      onAddNext={() => {
        if (item.next) {
          app.addGoal(item.next);
          app.showToast(`${getGoal(item.next).title} added to your board`);
        }
      }}
    />
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={cards}
        keyExtractor={(c) => c.id}
        renderItem={renderItem}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={cardH}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={64}
        getItemLayout={(_, index) => ({
          length: cardH,
          offset: cardH * index,
          index,
        })}
      />
      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <View style={styles.chips} pointerEvents="auto">
          <Pressable
            onPress={() => {
              setFilter('all');
              setCount(16);
            }}
            style={[styles.chip, filter === 'all' && styles.chipOn]}
          >
            <Text style={[styles.chipText, filter === 'all' && styles.chipTextOn]}>
              For you
            </Text>
          </Pressable>
          {goals.map((g) => (
            <Pressable
              key={g}
              onPress={() => {
                setFilter(g);
                setCount(16);
              }}
              style={[styles.chip, filter === g && styles.chipOn]}
            >
              <Text style={[styles.chipText, filter === g && styles.chipTextOn]}>
                {getGoal(g).title}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.infinityWrap} pointerEvents="none">
          <Text style={styles.infinity}>∞</Text>
        </View>
      </View>
      <Toast message={app.toast} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.black },
  topBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chips: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingRight: 8,
  },
  chip: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.white },
  chipText: {
    color: colors.white,
    fontSize: 13.5,
    fontFamily: fonts.sansSemi,
  },
  chipTextOn: { color: colors.ink },
  infinityWrap: {
    width: 36,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  infinity: {
    color: colors.white,
    fontSize: 22,
    opacity: 0.9,
    fontFamily: fonts.serif,
  },
});
