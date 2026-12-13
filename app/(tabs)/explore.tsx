import { Image } from 'expo-image';
import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Btn, Chip } from '@/src/components/ui/primitives';
import { TYPE_LABEL, makeCards } from '@/src/data/content';
import { getGoal } from '@/src/data/goals';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { FeedCard, GoalId } from '@/src/types';

export default function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const app = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | GoalId>('all');
  const [open, setOpen] = useState<FeedCard | null>(null);

  const goals = useMemo(
    () =>
      (app.goalIds.length
        ? app.goalIds
        : (['tango', 'paris', 'run'] as GoalId[])) as GoalId[],
    [app.goalIds],
  );

  const pool = useMemo(
    () => makeCards(36, filter === 'all' ? goals : [filter]),
    [filter, goals],
  );

  const shown = pool.filter((c) => {
    if (c.type === 'adjacent') return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${c.title} ${c.body} ${getGoal(c.goal).title}`.toLowerCase().includes(q);
  });

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 30 }}>
        <Text style={styles.title}>Explore</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search lessons, places, events"
          placeholderTextColor="#a09a8d"
          style={styles.search}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: 12 }}
          contentContainerStyle={{ gap: 6 }}
        >
          <Chip
            label="All goals"
            on={filter === 'all'}
            onPress={() => setFilter('all')}
          />
          {goals.map((g) => (
            <Chip
              key={g}
              label={getGoal(g).title}
              on={filter === g}
              onPress={() => setFilter(g)}
            />
          ))}
        </ScrollView>

        <View style={styles.grid}>
          {shown.map((c, i) => {
            const tall = i % 7 === 0;
            const textOnly =
              c.type === 'tidbit' || c.type === 'nudge' || c.type === 'recap';
            return (
              <Pressable
                key={c.id}
                onPress={() => setOpen(c)}
                style={[styles.tile, tall && styles.tileTall]}
              >
                {textOnly ? (
                  <View
                    style={[
                      styles.textTile,
                      {
                        backgroundColor:
                          colors.textBg[c.type as keyof typeof colors.textBg],
                        height: tall ? 244 : 120,
                      },
                    ]}
                  >
                    <Text style={styles.textTileBody} numberOfLines={tall ? 10 : 5}>
                      {c.body}
                    </Text>
                  </View>
                ) : (
                  <Image
                    source={c.img}
                    style={{ height: tall ? 244 : 120, width: '100%', borderRadius: 6 }}
                    contentFit="cover"
                  />
                )}
                <Text style={styles.type}>{TYPE_LABEL[c.type]}</Text>
              </Pressable>
            );
          })}
        </View>
        {!shown.length ? (
          <Text style={styles.empty}>Try another word, like tango or Paris.</Text>
        ) : null}
      </ScrollView>

      <Modal visible={!!open} transparent animationType="slide">
        <Pressable style={styles.modalBg} onPress={() => setOpen(null)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            {open ? (
              <>
                <Image
                  source={open.img}
                  style={{ height: 200, width: '100%', borderRadius: 16 }}
                  contentFit="cover"
                />
                <Text style={styles.sheetMeta}>
                  {TYPE_LABEL[open.type].toUpperCase()} · {open.meta}
                </Text>
                <Text style={styles.sheetTitle}>{open.title}</Text>
                <Text style={styles.sheetBody}>{open.body}</Text>
                <View style={styles.helpsBox}>
                  <Text style={{ fontFamily: fonts.sans, fontSize: 14 }}>
                    <Text style={{ fontFamily: fonts.sansBold }}>Helps your goal: </Text>
                    {getGoal(open.goal).title}
                  </Text>
                </View>
                <View style={{ marginTop: 14 }}>
                  <Btn label="Close" onPress={() => setOpen(null)} />
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: {
    fontFamily: fonts.serif,
    fontSize: 30,
    color: colors.ink,
    paddingHorizontal: 4,
  },
  search: {
    height: 46,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingHorizontal: 16,
    fontSize: 15,
    marginTop: 12,
    backgroundColor: colors.white,
    color: colors.ink,
    fontFamily: fonts.sans,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 12,
  },
  tile: {
    width: '32.5%',
    position: 'relative',
  },
  tileTall: {},
  textTile: {
    borderRadius: 6,
    padding: 8,
  },
  textTileBody: {
    color: colors.white,
    fontSize: 11.5,
    lineHeight: 15,
    fontFamily: fonts.serif,
  },
  type: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    right: 5,
    fontSize: 10,
    color: colors.white,
    fontFamily: fonts.sansSemi,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 3,
  },
  empty: {
    textAlign: 'center',
    color: colors.muted,
    marginTop: 30,
    fontFamily: fonts.sans,
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
  },
  sheetMeta: {
    fontSize: 12,
    fontFamily: fonts.sansBold,
    color: colors.muted,
    marginTop: 14,
  },
  sheetTitle: {
    fontFamily: fonts.serif,
    fontSize: 25,
    marginTop: 6,
    color: colors.ink,
  },
  sheetBody: {
    fontSize: 15,
    color: '#45423c',
    marginTop: 8,
    lineHeight: 22,
    fontFamily: fonts.sans,
  },
  helpsBox: {
    marginTop: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    padding: 12,
  },
});
