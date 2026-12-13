import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { colors, fonts } from '@/src/theme/colors';

/**
 * A small confirmation pill that slides in and fades out. On the feed it sits
 * under the chip bar so it never covers the words on a card.
 */
export function FeedToast({
  message,
  top,
  bottom,
  tone = 'dark',
}: {
  message: string;
  top?: number;
  bottom?: number;
  tone?: 'dark' | 'light';
}) {
  // Keep the last message on screen while it fades out.
  const [shown, setShown] = useState(message);
  if (message && message !== shown) setShown(message);

  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(message ? 1 : 0, { duration: message ? 180 : 240 }));
  }, [message, p]);

  const fromTop = top != null;
  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * (fromTop ? -10 : 10) }, { scale: 0.96 + p.value * 0.04 }],
  }));
  const light = tone === 'light';

  return (
    <View style={[styles.wrap, fromTop ? { top } : { bottom: bottom ?? 24 }]}>
      <Animated.View
        style={[styles.toast, light && styles.toastLight, style]}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
      >
        <Ionicons name="checkmark-circle" size={17} color={light ? colors.ink : colors.warm} />
        <Text style={[styles.text, light && styles.textLight]} numberOfLines={2}>
          {shown}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 80,
    pointerEvents: 'none',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: 420,
    backgroundColor: 'rgba(20,20,20,0.94)',
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
    boxShadow: '0px 8px 24px rgba(0,0,0,0.22)',
  },
  toastLight: { backgroundColor: 'rgba(255,255,255,0.97)' },
  text: { color: colors.white, fontSize: 14, fontFamily: fonts.sansMedium, flexShrink: 1 },
  textLight: { color: colors.ink },
});
