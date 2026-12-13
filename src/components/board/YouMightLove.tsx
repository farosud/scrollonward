import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { GOALS, getGoal } from '@/src/data/goals';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId } from '@/src/types';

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

  return (
    <View style={styles.grid}>
      {rest.map((g, i) => (
        <Pressable key={g.id} onPress={() => onAdd(g.id)} style={styles.tile}>
          <Image
            source={g.img}
            style={{ height: i % 3 === 0 ? 170 : 130, borderRadius: 14, width: '100%' }}
            contentFit="cover"
          />
          <View style={styles.plus}>
            <Text style={styles.plusText}>+</Text>
          </View>
          <Text style={styles.title}>{g.title}</Text>
          <Text style={styles.why}>
            Because you care about {getGoal(board[0] ?? 'tango').title.toLowerCase()}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    color: colors.muted,
    fontSize: 14,
    marginTop: 8,
    fontFamily: fonts.sans,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
  },
  tile: {
    width: '48%',
    position: 'relative',
  },
  plus: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 32,
    height: 32,
    borderRadius: 99,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: {
    fontSize: 20,
    color: colors.ink,
    fontFamily: fonts.sansSemi,
    marginTop: -2,
  },
  title: {
    fontSize: 13.5,
    fontFamily: fonts.sansSemi,
    marginTop: 6,
    color: colors.ink,
  },
  why: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
    fontFamily: fonts.sans,
  },
});
