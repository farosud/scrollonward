import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts } from '@/src/theme/colors';

import { GoalMarquee, HeroScrims, WelcomeMosaic } from './HeroBackdrop';
import { TopBar } from './TopBar';
import { Enter, PrimaryButton, ob } from './ui';

export type HeroStep = 'welcome' | 'swap';

/**
 * The two opening screens. Photos are the whole background, edge to edge and
 * under the status bar. Copy sits on a deep scrim at the bottom.
 */
export function HeroScreen({
  step,
  index,
  total,
  onNext,
  onBack,
}: {
  step: HeroStep;
  index: number;
  total: number;
  onNext: () => void;
  onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const swap = step === 'swap';

  // Welcome's mosaic sits above the marquee and fades away to reveal it.
  const mosaic = useSharedValue(swap ? 0 : 1);
  useEffect(() => {
    mosaic.set(
      withTiming(swap ? 0 : 1, { duration: 700, easing: Easing.inOut(Easing.quad) }),
    );
  }, [mosaic, swap]);
  const mosaicStyle = useAnimatedStyle(() => ({ opacity: mosaic.get() }));

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
      }}
    >
      <GoalMarquee width={size.width} height={size.height} />
      <Animated.View style={[StyleSheet.absoluteFill, mosaicStyle]} pointerEvents="none">
        <WelcomeMosaic />
      </Animated.View>
      <HeroScrims />

      <View style={{ paddingTop: insets.top + 4 }}>
        {swap ? (
          <Enter key="bar" duration={320}>
            <TopBar index={index} total={total} onBack={onBack} tone="light" />
          </Enter>
        ) : (
          <Enter key="brand" dy={-8} delay={120} style={styles.brand}>
            <View style={styles.mark}>
              <Text style={styles.markText}>S</Text>
            </View>
            <Text style={[styles.wordmark, styles.shadow]}>ScrollOnward</Text>
          </Enter>
        )}
      </View>

      <View style={[styles.copy, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={styles.copyInner}>
          {swap ? (
            <View key="swap">
              <Enter dy={18} delay={80}>
                <Text style={[styles.eyebrow, styles.shadow]}>THE SWAP</Text>
              </Enter>
              <Enter dy={22} delay={140}>
                <Text accessibilityRole="header" style={[styles.display, styles.shadow]}>
                  Get addicted to <Text style={styles.displayEm}>your own year</Text> instead
                </Text>
              </Enter>
              <Enter dy={22} delay={220}>
                <Text style={[styles.sub, styles.shadow]}>
                  Same endless scroll. Every card is picked for your goals.
                </Text>
              </Enter>
              <Enter dy={22} delay={300} style={styles.cta}>
                <PrimaryButton label="Continue" tone="light" onPress={onNext} />
              </Enter>
            </View>
          ) : (
            <View key="welcome">
              <Enter dy={18} delay={160}>
                <Text style={[styles.eyebrow, styles.shadow]}>DID YOU KNOW</Text>
              </Enter>
              <Enter dy={22} delay={220}>
                <Text accessibilityRole="header" style={[styles.display, styles.shadow]}>
                  You will scroll about <Text style={styles.displayEm}>2+ hours</Text> today.
                </Text>
              </Enter>
              <Enter dy={22} delay={300}>
                <Text style={[styles.sub, styles.shadow]}>
                  What if every one of those swipes moved you toward the life on your vision
                  board?
                </Text>
              </Enter>
              <Enter dy={22} delay={380} style={styles.cta}>
                <PrimaryButton label="Build my 2027 board" tone="light" onPress={onNext} />
              </Enter>
              <Enter delay={520}>
                <Text style={styles.disclaimer}>
                  The 2+ hours stat still needs a source before launch.
                </Text>
              </Enter>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ob.heroInk, overflow: 'hidden' },
  shadow: {
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 14,
  },
  brand: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markText: { fontFamily: fonts.serifItalic, fontSize: 18, lineHeight: 22, color: colors.ink },
  wordmark: { fontFamily: fonts.serif, fontSize: 22, letterSpacing: -0.2, color: colors.white },
  copy: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: ob.gutter,
    alignItems: 'center',
  },
  copyInner: { width: '100%', maxWidth: ob.maxWidth },
  eyebrow: {
    fontFamily: fonts.sansSemi,
    fontSize: 12,
    letterSpacing: 2.2,
    color: colors.warm,
    marginBottom: 12,
  },
  display: {
    fontFamily: fonts.serif,
    fontSize: 44,
    lineHeight: 48,
    letterSpacing: -0.9,
    color: colors.white,
  },
  displayEm: { fontFamily: fonts.serifItalic },
  sub: {
    fontFamily: fonts.sans,
    fontSize: 17,
    lineHeight: 25,
    color: 'rgba(255,255,255,0.86)',
    marginTop: 14,
  },
  cta: { marginTop: 28 },
  disclaimer: {
    fontFamily: fonts.sans,
    fontSize: 11.5,
    lineHeight: 16,
    color: 'rgba(255,255,255,0.55)',
    textAlign: 'center',
    marginTop: 14,
  },
});
