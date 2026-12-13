import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getGoal } from '@/src/data/goals';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId } from '@/src/types';

const HEIGHTS = [210, 150, 170, 230, 140, 190];

export function MasonryBoard({
  goalIds,
  showFutureYou,
  onOpen,
}: {
  goalIds: GoalId[];
  showFutureYou?: boolean;
  onOpen?: (id: GoalId) => void;
}) {
  if (!goalIds.length) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>Your drops land here.</Text>
      </View>
    );
  }

  const cols: GoalId[][] = [[], []];
  goalIds.forEach((id, i) => cols[i % 2].push(id));

  return (
    <View style={styles.row}>
      {cols.map((col, ci) => (
        <View key={ci} style={styles.col}>
          {col.map((id, j) => {
            const g = getGoal(id);
            const useFy = !!(showFutureYou && g.fy);
            const h = HEIGHTS[(ci + j * 2) % HEIGHTS.length];
            return (
              <Pressable
                key={id}
                onPress={() => onOpen?.(id)}
                style={styles.tile}
              >
                <Image
                  source={useFy ? g.fy : g.img}
                  style={{ height: h, width: '100%', borderRadius: 18 }}
                  contentFit="cover"
                />
                {useFy ? (
                  <View style={styles.fyBadge}>
                    <Text style={styles.fyBadgeText}>YOU IN 2027</Text>
                  </View>
                ) : null}
                <View style={styles.chip}>
                  <Text style={styles.chipText}>{g.title}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    marginTop: 16,
    padding: 20,
    borderRadius: 18,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#d9d4c9',
  },
  emptyText: {
    color: colors.muted,
    textAlign: 'center',
    fontSize: 14,
    fontFamily: fonts.sans,
  },
  row: { flexDirection: 'row', gap: 10, marginTop: 16 },
  col: { flex: 1, gap: 10 },
  tile: { position: 'relative' },
  chip: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: {
    fontSize: 12.5,
    fontFamily: fonts.sansSemi,
    color: colors.ink,
  },
  fyBadge: {
    position: 'absolute',
    left: 8,
    top: 8,
    backgroundColor: 'rgba(20,20,20,0.6)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  fyBadgeText: {
    color: colors.white,
    fontSize: 10,
    fontFamily: fonts.sansBold,
    letterSpacing: 0.6,
  },
});
