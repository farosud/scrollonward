import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId } from '@/src/types';

const FALLBACK_GOALS: GoalId[] = ['tango', 'paris', 'run'];

type Tile = { key: string; source: number; title: string; isFutureYou: boolean };

function pickTiles(goalIds: GoalId[], futureYou: boolean): Tile[] {
  const ids = [...goalIds];
  for (const id of FALLBACK_GOALS) {
    if (ids.length >= 3) break;
    if (!ids.includes(id)) ids.push(id);
  }
  const tiles = ids.map((id) => {
    const g = getGoal(id);
    const useFy = futureYou && !!g.fy;
    return {
      key: id,
      source: useFy && g.fy ? g.fy : g.img,
      title: g.title,
      isFutureYou: useFy,
    };
  });
  // Lead with a future-you tile when there is one, so the user sees themselves first.
  const lead = tiles.findIndex((t) => t.isFutureYou);
  if (lead > 0) tiles.unshift(...tiles.splice(lead, 1));
  return tiles.slice(0, 3);
}

/**
 * Paywall hero: the user's own board as three fanned cards. Uses their
 * future-you images when the selfie step was completed, otherwise goal photos.
 */
export function BoardFan({
  goalIds,
  futureYou,
}: {
  goalIds: GoalId[];
  futureYou: boolean;
}) {
  const [center, left, right] = pickTiles(goalIds, futureYou);

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Your 2027 board: ${[center, left, right]
        .map((t) => t.title)
        .join(', ')}`}
    >
      <View style={[styles.card, styles.side, styles.left]}>
        <Image source={left.source} style={styles.img} contentFit="cover" />
      </View>
      <View style={[styles.card, styles.side, styles.right]}>
        <Image source={right.source} style={styles.img} contentFit="cover" />
      </View>
      <View style={[styles.card, styles.center]}>
        <Image source={center.source} style={styles.img} contentFit="cover" />
        {center.isFutureYou ? (
          <View style={styles.fyBadge}>
            <Text style={styles.fyBadgeText}>YOU IN 2027</Text>
          </View>
        ) : null}
        <View style={styles.chip}>
          <View style={styles.chipDot} />
          <Text style={styles.chipText} numberOfLines={1}>
            {center.title}
          </Text>
        </View>
      </View>
      {futureYou ? (
        <View style={styles.avatar}>
          <Image source={Images.selfie} style={styles.avatarImg} contentFit="cover" />
        </View>
      ) : null}
    </View>
  );
}

const CARD_SHADOW = '0px 10px 28px rgba(60,40,10,0.16)';

const styles = StyleSheet.create({
  wrap: {
    height: 172,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    position: 'absolute',
    backgroundColor: colors.white,
    padding: 5,
    borderRadius: 20,
    boxShadow: CARD_SHADOW,
  },
  img: { flex: 1, width: '100%', borderRadius: 15 },
  center: { width: 128, height: 164, top: 4 },
  side: { width: 106, height: 136, top: 22 },
  left: { transform: [{ translateX: -98 }, { rotate: '-8deg' }] },
  right: { transform: [{ translateX: 98 }, { rotate: '8deg' }] },
  fyBadge: {
    position: 'absolute',
    left: 11,
    top: 11,
    backgroundColor: 'rgba(20,20,20,0.66)',
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  fyBadgeText: {
    color: colors.white,
    fontSize: 8.5,
    lineHeight: 12,
    fontFamily: fonts.sansBold,
    letterSpacing: 0.6,
  },
  chip: {
    position: 'absolute',
    left: 11,
    bottom: 11,
    maxWidth: 106,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#e08a00' },
  chipText: {
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 14,
    fontFamily: fonts.sansSemi,
    color: colors.ink,
  },
  avatar: {
    position: 'absolute',
    top: -6,
    left: '50%',
    marginLeft: 38,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: colors.white,
    backgroundColor: colors.white,
    overflow: 'hidden',
    boxShadow: '0px 4px 12px rgba(60,40,10,0.22)',
  },
  avatarImg: { width: '100%', height: '100%' },
});
