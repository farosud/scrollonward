import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/src/theme/colors';

const OUT_MS = 200;

/**
 * A light bottom sheet: fades a backdrop in and slides content up. It stays
 * mounted for a moment after `visible` turns false so it can slide away.
 */
export function BottomSheet({
  visible,
  onClose,
  children,
  flush,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** No padding, for sheets that start with a full-bleed image. */
  flush?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      progress.set(withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) }));
      return;
    }
    progress.set(withTiming(0, { duration: OUT_MS, easing: Easing.in(Easing.quad) }));
    const t = setTimeout(() => setMounted(false), OUT_MS + 20);
    return () => clearTimeout(t);
  }, [visible, progress]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * Math.min(520, height * 0.6) }],
  }));

  if (!mounted) return null;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            { maxHeight: height - insets.top - 24 },
            !flush && { paddingHorizontal: 20, paddingTop: 10 },
            { paddingBottom: Math.max(insets.bottom, 12) + 10 },
            sheetStyle,
          ]}
        >
          {!flush ? <View style={styles.grabber} /> : null}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(8,8,10,0.55)' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: colors.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 99,
    backgroundColor: '#d9d4c9',
    marginBottom: 14,
  },
});
