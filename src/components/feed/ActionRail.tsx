import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { CORAL, MINT, type IconName } from '@/src/components/feed/ui';
import { colors, fonts } from '@/src/theme/colors';

type Kind = 'save' | 'plan' | 'done' | 'less';

const CONFIG: Record<
  Kind,
  { icon: IconName; iconOn: IconName; label: string; labelOn: string; tint: string }
> = {
  save: { icon: 'heart-outline', iconOn: 'heart', label: 'Save', labelOn: 'Saved', tint: CORAL },
  plan: {
    icon: 'bookmark-outline',
    iconOn: 'bookmark',
    label: 'Plan',
    labelOn: 'Planned',
    tint: colors.warm,
  },
  done: {
    icon: 'checkmark',
    iconOn: 'checkmark-done',
    label: 'Did it',
    labelOn: 'Done',
    tint: MINT,
  },
  less: {
    icon: 'ellipsis-horizontal',
    iconOn: 'ellipsis-horizontal',
    label: 'Less',
    labelOn: 'Less',
    tint: colors.white,
  },
};

const SPRING = { damping: 9, stiffness: 260, mass: 0.6 };

function ActionButton({
  kind,
  active,
  onPress,
  accessibilityLabel,
}: {
  kind: Kind;
  active?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const cfg = CONFIG[kind];
  const scale = useSharedValue(1);
  const lift = useSharedValue(0);
  const tilt = useSharedValue(0);
  const ring = useSharedValue(0);
  const press = useSharedValue(1);
  const wasActive = useRef(!!active);

  // Celebrate when the state turns on, however it was triggered (the rail, a
  // double tap on the card, or a button elsewhere on the card).
  useEffect(() => {
    if (active && !wasActive.current) {
      ring.set(0);
      ring.set(withTiming(1, { duration: 520, easing: Easing.out(Easing.quad) }));
      if (kind === 'save') {
        // Heart pop.
        scale.set(withSequence(
          withTiming(0.6, { duration: 90 }),
          withSpring(1.28, SPRING),
          withSpring(1, SPRING),
        ));
      } else if (kind === 'plan') {
        // Bookmark bounce.
        lift.set(withSequence(
          withTiming(-11, { duration: 140, easing: Easing.out(Easing.quad) }),
          withSpring(0, { damping: 6, stiffness: 240, mass: 0.6 }),
        ));
        scale.set(withSequence(withTiming(1.12, { duration: 140 }), withSpring(1, SPRING)));
      } else {
        // Check mark swings into place.
        tilt.set(withSequence(withTiming(-24, { duration: 90 }), withSpring(0, SPRING)));
        scale.set(withSequence(withTiming(1.25, { duration: 120 }), withSpring(1, SPRING)));
      }
    }
    wasActive.current = !!active;
  }, [active, kind, lift, ring, scale, tilt]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: lift.value },
      { scale: scale.value },
      { rotate: `${tilt.value}deg` },
    ],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : (1 - ring.value) * 0.7,
    transform: [{ scale: 0.7 + ring.value * 0.85 }],
  }));
  const btnStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));

  return (
    <Pressable
      onPress={() => {
        if (kind === 'less') {
          scale.set(withSequence(
            withTiming(0.8, { duration: 90 }),
            withDelay(40, withSpring(1, SPRING)),
          ));
        }
        onPress();
      }}
      onPressIn={() => {
        press.set(withTiming(0.9, { duration: 80 }));
      }}
      onPressOut={() => {
        press.set(withSpring(1, SPRING));
      }}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={kind === 'less' ? undefined : { selected: !!active }}
      style={styles.action}
    >
      <Animated.View style={[styles.btn, active && styles.btnOn, btnStyle]}>
        <Animated.View style={[styles.ring, { borderColor: cfg.tint }, ringStyle]} />
        <Animated.View style={iconStyle}>
          <Ionicons
            name={active ? cfg.iconOn : cfg.icon}
            size={kind === 'save' ? 25 : 23}
            color={active ? cfg.tint : colors.white}
          />
        </Animated.View>
      </Animated.View>
      <Text style={styles.label}>{active ? cfg.labelOn : cfg.label}</Text>
    </Pressable>
  );
}

export function ActionRail({
  title,
  saved,
  planned,
  didIt,
  onSave,
  onPlan,
  onDidIt,
  onLess,
}: {
  title: string;
  saved: boolean;
  planned: boolean;
  didIt: boolean;
  onSave: () => void;
  onPlan: () => void;
  onDidIt: () => void;
  onLess: () => void;
}) {
  return (
    <View style={styles.rail}>
      <ActionButton
        kind="save"
        active={saved}
        onPress={onSave}
        accessibilityLabel={saved ? `Remove ${title} from saved` : `Save ${title}`}
      />
      <ActionButton
        kind="plan"
        active={planned}
        onPress={onPlan}
        accessibilityLabel={
          planned ? `${title} is in this week's plan` : `Add ${title} to this week's plan`
        }
      />
      <ActionButton
        kind="done"
        active={didIt}
        onPress={onDidIt}
        accessibilityLabel={didIt ? `${title} marked as done` : `Mark ${title} as done`}
      />
      <ActionButton kind="less" onPress={onLess} accessibilityLabel="Show less like this" />
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    position: 'absolute',
    right: 10,
    bottom: 26,
    gap: 12,
    alignItems: 'center',
  },
  action: { alignItems: 'center', gap: 4, minWidth: 56 },
  btn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(22,22,24,0.38)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnOn: {
    backgroundColor: 'rgba(22,22,24,0.55)',
    borderColor: 'rgba(255,255,255,0.34)',
  },
  ring: {
    position: 'absolute',
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    pointerEvents: 'none',
  },
  label: {
    color: colors.white,
    fontSize: 11.5,
    fontFamily: fonts.sansSemi,
  },
});
