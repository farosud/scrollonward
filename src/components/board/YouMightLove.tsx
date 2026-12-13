import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { GOALS, getGoal } from '@/src/data/goals';
import { colors, fonts } from '@/src/theme/colors';
import type { Goal, GoalId } from '@/src/types';

const HEIGHTS = [190, 140, 150, 200, 160, 180];

export function YouMightLove({
  board,
  onAdd,
}: {
  board: GoalId[];
  onAdd: (id: GoalId) => void;
}) {
  const rest = GOALS.filter((g) => !board.includes(g.id));
  if (!rest.length) {
    return (
      <Text style={styles.empty}>
        Everything is on your board. Drop something new any time.
      </Text>
    );
  }

  const cols: Goal[][] = [[], []];
  rest.forEach((g, i) => cols[i % 2].push(g));
  const because = `Because you care about ${getGoal(board[0] ?? 'tango').title.toLowerCase()}`;

  return (
    <View style={styles.grid}>
      {cols.map((col, ci) => (
        <View key={ci} style={styles.col}>
          {col.map((g, j) => (
            <Pressable
              key={g.id}
              onPress={() => onAdd(g.id)}
              accessibilityRole="button"
              accessibilityLabel={`Add ${g.title}`}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <View style={[styles.photo, { height: HEIGHTS[(ci + j * 2) % HEIGHTS.length] }]}>
                <Image source={g.img} style={StyleSheet.absoluteFill} contentFit="cover" />
                <View style={styles.plus}>
                  <View style={styles.plusBar} />
                  <View style={[styles.plusBar, styles.plusBarV]} />
                </View>
              </View>
              <Text style={styles.title}>{g.title}</Text>
              <Text style={styles.why}>{because}</Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 10,
    fontFamily: fonts.sans,
  },
  grid: { flexDirection: 'row', gap: 12, marginTop: 14 },
  col: { flex: 1, gap: 16 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  photo: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: colors.line,
  },
  plus: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  plusBar: {
    position: 'absolute',
    width: 13,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.ink,
  },
  plusBarV: { transform: [{ rotate: '90deg' }] },
  title: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fonts.sansSemi,
    marginTop: 8,
    color: colors.ink,
  },
  why: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
    marginTop: 2,
    fontFamily: fonts.sans,
  },
});
