import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import {
  MARQUEE_SPEEDS,
  MARQUEE_TILES,
  MOSAIC_SWAP_ORDER,
  WELCOME_MOSAIC,
  type MarqueeTile,
} from '@/src/data/onboardingHero';
import { colors, fonts } from '@/src/theme/colors';

import { ob } from './ui';

const SEAM = 2;

/* ---------- welcome: full-bleed mosaic ---------- */

/**
 * Edge to edge photo mosaic. The whole wall drifts slowly (a long zoom), and
 * one tile at a time crossfades to a second photo, so it never sits still.
 */
export function WelcomeMosaic() {
  const [tick, setTick] = useState(0);
  const zoom = useSharedValue(1.02);

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 2600);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    zoom.set(
      withRepeat(withTiming(1.1, { duration: 16000, easing: Easing.inOut(Easing.quad) }), -1, true),
    );
    return () => cancelAnimation(zoom);
  }, [zoom]);

  const drift = useAnimatedStyle(() => ({ transform: [{ scale: zoom.get() }] }));

  // Tile n in the swap order has flipped once for every full pass that reached it.
  const flipped = (col: number, row: number) => {
    const slot = MOSAIC_SWAP_ORDER.findIndex(([c, r]) => c === col && r === row);
    if (slot < 0) return false;
    const passes = Math.floor((tick + MOSAIC_SWAP_ORDER.length - 1 - slot) / MOSAIC_SWAP_ORDER.length);
    return passes % 2 === 1;
  };

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.mosaic, drift]}>
      {WELCOME_MOSAIC.map((column, ci) => (
        <View key={ci} style={styles.mosaicCol}>
          {column.map((tile, ri) => (
            <View key={ri} style={{ flex: tile.flex, backgroundColor: '#1a1614' }}>
              <Image
                source={tile.images[flipped(ci, ri) ? 1 : 0]}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={1400}
                accessible={false}
              />
            </View>
          ))}
        </View>
      ))}
    </Animated.View>
  );
}

/* ---------- swap: endless marquee ---------- */

function MarqueeColumn({
  tiles,
  width,
  viewHeight,
  speed,
  phase,
}: {
  tiles: MarqueeTile[];
  width: number;
  viewHeight: number;
  /** Points per second. Negative scrolls downward. */
  speed: number;
  /** Starting offset, so neighbouring columns do not line up. */
  phase: number;
}) {
  const setHeight = tiles.reduce((sum, t) => sum + Math.round(width * t.ratio) + SEAM, 0);
  const copies = Math.ceil((viewHeight + phase) / setHeight) + 1;
  const y = useSharedValue(-phase);

  useEffect(() => {
    // One full set of tiles per loop, so the restart is invisible.
    const from = speed > 0 ? -phase : -phase - setHeight;
    const to = speed > 0 ? -phase - setHeight : -phase;
    y.set(from);
    y.set(
      withRepeat(
        withTiming(to, {
          duration: (setHeight / Math.abs(speed)) * 1000,
          easing: Easing.linear,
        }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(y);
  }, [y, phase, setHeight, speed]);

  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));

  return (
    <View style={{ width, height: viewHeight, overflow: 'hidden' }}>
      <Animated.View style={move}>
        {Array.from({ length: copies }, (_, copy) =>
          tiles.map((tile, i) => (
            <View
              key={`${copy}-${i}`}
              style={{
                width,
                height: Math.round(width * tile.ratio),
                marginBottom: SEAM,
                backgroundColor: '#1a1614',
              }}
            >
              <Image
                source={tile.img}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                accessible={false}
              />
              <LinearGradient
                colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.45)']}
                style={styles.tileShade}
                pointerEvents="none"
              />
              <View style={styles.tileLabel}>
                <View style={styles.tileDot} />
                <Text numberOfLines={1} style={styles.tileLabelText}>
                  {tile.label}
                </Text>
              </View>
            </View>
          )),
        )}
      </Animated.View>
    </View>
  );
}

/**
 * Full-bleed, always moving wall of goal cards. Columns alternate direction
 * and speed, like several feeds scrolling at once.
 */
export function GoalMarquee({ width, height }: { width: number; height: number }) {
  if (width <= 0 || height <= 0) return null;

  const count = Math.max(3, Math.min(MARQUEE_SPEEDS.length, Math.round(width / 150)));
  const colWidth = (width - SEAM * (count - 1)) / count;
  const columns: MarqueeTile[][] = Array.from({ length: count }, () => []);
  MARQUEE_TILES.forEach((tile, i) => columns[i % count].push(tile));

  return (
    <View style={[StyleSheet.absoluteFill, styles.marquee]} pointerEvents="none">
      {columns.map((tiles, i) => (
        <MarqueeColumn
          key={`${count}-${i}`}
          tiles={tiles}
          width={colWidth}
          viewHeight={height}
          speed={MARQUEE_SPEEDS[i % MARQUEE_SPEEDS.length]}
          phase={Math.round(colWidth * (i % 2 === 0 ? 0.35 : 0.9))}
        />
      ))}
    </View>
  );
}

/* ---------- scrims ---------- */

/**
 * Keeps the status bar, the top controls and the copy readable over any photo:
 * a short fade from the top and a long, deep one from the bottom.
 */
export function HeroScrims() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient
        colors={['rgba(13,11,10,0.72)', 'rgba(13,11,10,0.28)', 'rgba(13,11,10,0)']}
        locations={[0, 0.55, 1]}
        style={styles.scrimTop}
      />
      <LinearGradient
        colors={[
          'rgba(13,11,10,0)',
          'rgba(13,11,10,0.62)',
          'rgba(13,11,10,0.93)',
          'rgba(13,11,10,0.98)',
        ]}
        locations={[0, 0.28, 0.5, 1]}
        style={styles.scrimBottom}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mosaic: { flexDirection: 'row', gap: SEAM, backgroundColor: ob.heroInk },
  mosaicCol: { flex: 1, gap: SEAM },
  marquee: { flexDirection: 'row', gap: SEAM, backgroundColor: ob.heroInk },
  tileShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 64 },
  tileLabel: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tileDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.warm },
  tileLabelText: {
    flexShrink: 1,
    fontFamily: fonts.sansSemi,
    fontSize: 11,
    color: colors.white,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  scrimTop: { position: 'absolute', left: 0, right: 0, top: 0, height: 190 },
  scrimBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '72%' },
});
