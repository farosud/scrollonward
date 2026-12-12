import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors, fonts } from '@/src/theme/colors';
import type { CardType } from '@/src/types';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Icon and short label for each card type, shared by the feed and Explore. */
export const TYPE_META: Record<CardType, { icon: IconName; label: string }> = {
  lesson: { icon: 'play', label: 'Lesson' },
  tidbit: { icon: 'bulb-outline', label: 'Tidbit' },
  tip: { icon: 'sparkles-outline', label: 'Tips' },
  school: { icon: 'location-outline', label: 'Place' },
  event: { icon: 'calendar-outline', label: 'Event' },
  nudge: { icon: 'trending-up', label: 'Progress' },
  creator: { icon: 'person-circle-outline', label: 'Creator' },
  recap: { icon: 'leaf-outline', label: 'Recap' },
  future: { icon: 'sparkles', label: 'You in 2027' },
  adjacent: { icon: 'shuffle', label: 'Discover' },
};

/** Deep background per card type, so formats are easy to tell apart. */
export const TYPE_BG: Record<CardType, string> = {
  lesson: colors.black,
  creator: colors.black,
  future: colors.black,
  event: '#1b0f2e',
  tidbit: colors.textBg.tidbit,
  tip: '#17171a',
  school: '#101113',
  nudge: colors.textBg.nudge,
  recap: colors.textBg.recap,
  adjacent: '#191a33',
};

export const CREAM = '#fdf1dc';
export const CORAL = '#ff6f61';
export const MINT = '#8fe3b0';

/**
 * A linear gradient without native modules: React Native and the web both
 * understand a CSS `linear-gradient` in `backgroundImage`.
 */
export function Scrim({
  stops,
  direction = 'to bottom',
  style,
}: {
  stops: string[];
  direction?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.noTouch,
        style,
        { backgroundImage: `linear-gradient(${direction}, ${stops.join(', ')})` },
      ]}
    />
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A pressable that gently shrinks while held and springs back. */
export function PressableScale({
  children,
  onPress,
  style,
  scaleTo = 0.95,
  disabled,
  hitSlop,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
  accessibilityHint,
  testID,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  disabled?: boolean;
  hitSlop?: number;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  accessibilityHint?: string;
  testID?: string;
}) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      testID={testID}
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={onPress}
      onPressIn={() => {
        scale.set(withTiming(scaleTo, { duration: 90 }));
      }}
      onPressOut={() => {
        scale.set(withSpring(1, { damping: 12, stiffness: 240, mass: 0.6 }));
      }}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      accessibilityHint={accessibilityHint}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** The "Helps: goal" label every card carries. */
export function HelpsPill({ label, light }: { label: string; light?: boolean }) {
  return (
    <View style={[styles.helps, light && styles.helpsLight]}>
      <View style={styles.helpsDot} />
      <Text style={[styles.helpsText, light && styles.helpsTextLight]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Avatar({
  handle,
  size = 26,
  dark,
}: {
  handle: string;
  size?: number;
  dark?: boolean;
}) {
  const initial = handle.replace('@', '').charAt(0).toUpperCase();
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: dark ? colors.ink : colors.white,
        },
      ]}
    >
      <Text
        style={{
          fontFamily: fonts.sansBold,
          fontSize: size * 0.44,
          color: dark ? colors.white : colors.ink,
        }}
      >
        {initial}
      </Text>
    </View>
  );
}

/** A small rounded button used for calls to action on cards. */
export function PillButton({
  label,
  onPress,
  icon,
  variant = 'solid',
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  icon?: IconName;
  variant?: 'solid' | 'ghost' | 'warm' | 'done';
  accessibilityLabel?: string;
}) {
  const fg = variant === 'ghost' || variant === 'done' ? colors.white : colors.ink;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.pill,
        variant === 'ghost' && styles.pillGhost,
        variant === 'warm' && styles.pillWarm,
        variant === 'done' && styles.pillDone,
      ]}
    >
      {icon ? <Ionicons name={icon} size={16} color={fg} /> : null}
      <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  noTouch: { pointerEvents: 'none' },
  helps: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(40,30,16,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,214,150,0.4)',
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  helpsLight: {
    backgroundColor: colors.softYellow,
    borderColor: '#f1dfae',
  },
  helpsDot: {
    width: 7,
    height: 7,
    borderRadius: 99,
    backgroundColor: colors.warm,
  },
  helpsText: {
    color: '#ffe2b0',
    fontSize: 12.5,
    fontFamily: fonts.sansSemi,
    flexShrink: 1,
  },
  helpsTextLight: { color: '#7a5a12' },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 44,
    backgroundColor: colors.white,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  pillGhost: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  pillWarm: { backgroundColor: colors.warm },
  pillDone: {
    backgroundColor: 'rgba(143,227,176,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(143,227,176,0.55)',
  },
  pillText: {
    fontFamily: fonts.sansSemi,
    fontSize: 14.5,
  },
});
