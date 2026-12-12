import { Image } from 'expo-image';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { getGoal } from '@/src/data/goals';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId } from '@/src/types';

const HEIGHTS = [210, 150, 170, 230, 140, 190];

/** A new tile fades up and settles into place, slightly overshooting. */
function Settle({ children }: { children: React.ReactNode }) {
  const p = useSharedValue(0);

  useEffect(() => {
    p.set(withTiming(1, { duration: 460, easing: Easing.out(Easing.back(1.6)) }));
  }, [p]);

  const style = useAnimatedStyle(() => {
    const v = p.get();
    return {
      opacity: Math.min(1, v * 1.6),
      transform: [{ translateY: (1 - v) * 14 }, { scale: 0.94 + v * 0.06 }],
    };
  });

  return <Animated.View style={style}>{children}</Animated.View>;
}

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
        <View style={styles.emptyTiles}>
          <View style={[styles.emptyTile, { height: 34 }]} />
          <View style={[styles.emptyTile, { height: 24 }]} />
        </View>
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
              <Settle key={id}>
                <Pressable
                  onPress={() => onOpen?.(id)}
                  disabled={!onOpen}
                  accessibilityRole={onOpen ? 'button' : 'image'}
                  accessibilityLabel={g.title}
                  style={[styles.tile, { height: h }]}
                >
                  <Image
                    source={useFy ? g.fy : g.img}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    transition={250}
                  />
                  {useFy ? (
                    <View style={styles.fyBadge}>
                      <Text style={styles.fyBadgeText}>YOU IN 2027</Text>
                    </View>
                  ) : null}
                  <View style={styles.chipRow}>
                    <View style={styles.chip}>
                      <View style={styles.chipDot} />
                      <Text numberOfLines={1} style={styles.chipText}>
                        {g.title}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </Settle>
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
    paddingVertical: 26,
    paddingHorizontal: 20,
    borderRadius: 20,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#d9d4c9',
    alignItems: 'center',
    gap: 12,
  },
  emptyTiles: { flexDirection: 'row', alignItems: 'flex-end', gap: 5 },
  emptyTile: { width: 24, borderRadius: 7, backgroundColor: colors.line },
  emptyText: {
    color: colors.muted,
    textAlign: 'center',
    fontSize: 14,
    fontFamily: fonts.sans,
  },
  row: { flexDirection: 'row', gap: 12, marginTop: 16 },
  col: { flex: 1, gap: 12 },
  tile: {
    position: 'relative',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: colors.line,
  },
  chipRow: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    flexDirection: 'row',
  },
  chip: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.warm },
  chipText: {
    flexShrink: 1,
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
