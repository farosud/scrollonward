import React from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/src/theme/colors';

import { ChevronLeft, PressableScale, ob } from './ui';

/**
 * Back button plus one dash per onboarding step. `tone="light"` is the glassy
 * version that sits on top of the photo heroes.
 */
export function TopBar({
  index,
  total,
  onBack,
  tone = 'ink',
}: {
  index: number;
  total: number;
  onBack: () => void;
  tone?: 'ink' | 'light';
}) {
  const light = tone === 'light';
  const on = light ? colors.white : colors.ink;
  const off = light ? 'rgba(255,255,255,0.3)' : ob.track;

  return (
    <View style={styles.bar}>
      <PressableScale
        onPress={onBack}
        accessibilityLabel="Back"
        hitSlop={8}
        to={0.92}
        style={[styles.back, light ? styles.backLight : styles.backInk]}
      >
        <ChevronLeft color={on} />
      </PressableScale>
      <View
        style={styles.dashes}
        accessibilityRole="progressbar"
        accessibilityLabel={`Step ${index + 1} of ${total}`}
        accessibilityValue={{ min: 0, max: total, now: index + 1 }}
      >
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.dash, { backgroundColor: i <= index ? on : off }]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 56,
    paddingHorizontal: ob.gutter - 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  back: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  backInk: { backgroundColor: colors.white, borderColor: colors.line },
  backLight: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderColor: 'rgba(255,255,255,0.28)',
  },
  dashes: { flex: 1, flexDirection: 'row', gap: 4, alignItems: 'center', paddingRight: 4 },
  dash: { flex: 1, height: 4, borderRadius: 2 },
});
