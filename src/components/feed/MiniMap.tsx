import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors, fonts } from '@/src/theme/colors';

/**
 * A small illustrated map for nearby places. It is drawn with plain views so it
 * works everywhere without a maps SDK; real place data comes later from a
 * places provider, shown with its attribution.
 */
export function MiniMap({
  label,
  active = true,
  style,
  compact,
}: {
  label?: string;
  /** Drops the pin when the card comes into view. */
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const drop = useSharedValue(active ? 1 : 0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (active) {
      drop.set(0);
      drop.set(withDelay(140, withSpring(1, { damping: 9, stiffness: 180, mass: 0.7 })));
      pulse.set(0);
      pulse.set(withDelay(
        420,
        withSequence(
          withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 0 }),
          withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }),
        ),
      ));
    }
  }, [active, drop, pulse]);

  const pinStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, drop.value * 2),
    transform: [{ translateY: (1 - drop.value) * -46 }],
  }));
  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulse.value === 0 ? 0 : (1 - pulse.value) * 0.5,
    transform: [{ scale: 0.4 + pulse.value * 1.8 }],
  }));

  const pin = compact ? 30 : 46;

  return (
    <View style={[styles.map, style]} accessibilityRole="image" accessibilityLabel="Map preview">
      <View style={styles.water} />
      <View style={[styles.park, { left: '34%', top: '34%', width: '30%', height: '24%' }]} />
      <View style={[styles.park, { left: '76%', top: '68%', width: '17%', height: '19%' }]} />
      <View style={[styles.road, styles.diagonal]} />
      <View style={[styles.road, { left: 0, right: 0, top: '62%', height: compact ? 7 : 13 }]} />
      <View style={[styles.road, { top: 0, bottom: 0, left: '68%', width: compact ? 7 : 13 }]} />
      <View style={[styles.avenue, { left: 0, right: 0, top: '25%', height: compact ? 4 : 7 }]} />
      <View style={[styles.avenue, { top: 0, bottom: 0, left: '27%', width: compact ? 4 : 7 }]} />

      <View style={styles.pinWrap}>
        <Animated.View style={[styles.pulse, pulseStyle]} />
        <Animated.View style={[{ marginTop: -pin * 0.8 }, pinStyle]}>
          <Ionicons name="location" size={pin} color="#e8473f" />
        </Animated.View>
      </View>

      {label ? (
        <View style={styles.label}>
          <Ionicons name="navigate" size={12} color={colors.ink} />
          <Text style={styles.labelText}>{label}</Text>
        </View>
      ) : null}
      {!compact ? <Text style={styles.attribution}>Map preview · demo data</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  map: {
    backgroundColor: '#eceae1',
    borderRadius: 22,
    overflow: 'hidden',
  },
  water: {
    position: 'absolute',
    right: '-18%',
    top: '-30%',
    width: '40%',
    height: '70%',
    backgroundColor: '#bcd8ec',
    borderRadius: 40,
    transform: [{ rotate: '18deg' }],
  },
  park: {
    position: 'absolute',
    backgroundColor: '#cfe1c0',
    borderRadius: 8,
  },
  road: { position: 'absolute', backgroundColor: colors.white },
  avenue: { position: 'absolute', backgroundColor: '#f2d78c' },
  diagonal: {
    left: '-20%',
    right: '-20%',
    top: '48%',
    height: 11,
    transform: [{ rotate: '-36deg' }],
  },
  pinWrap: {
    position: 'absolute',
    left: '49%',
    top: '48%',
    width: 0,
    height: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulse: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#e8473f',
  },
  label: {
    position: 'absolute',
    left: 12,
    top: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.white,
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  labelText: { fontFamily: fonts.sansSemi, fontSize: 12.5, color: colors.ink },
  attribution: {
    position: 'absolute',
    right: 12,
    bottom: 9,
    fontFamily: fonts.sans,
    fontSize: 10.5,
    color: '#77736b',
  },
});
