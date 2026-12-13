import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { paywallHref } from '@/src/components/paywall/open';
import { useRestorePurchases } from '@/src/components/paywall/usePurchases';
import { track } from '@/src/services/analytics/track';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';

type GatedFeature = 'feed' | 'plan';

const COPY: Record<GatedFeature, { title: string; body: string }> = {
  feed: {
    title: 'Your endless scroll is part of Plus',
    body: 'Lessons, places and ideas for your goals, one card at a time. It opens with a free trial.',
  },
  plan: {
    title: 'Your weekly plan is part of Plus',
    body: 'Milestones and a first step for each goal, in one calm list. It opens with a free trial.',
  },
};

function goalLine(count: number): string {
  return count === 1 ? '1 goal on your board is ready to go.' : `${count} goals on your board are ready to go.`;
}

/**
 * What a Plus tab shows to someone on the free tier: what it is, one way in
 * (the paywall) and one way back to what they already own (restore). Never a
 * dead end: the tab bar is still there, and the board, drops and Explore are free.
 */
export function PlusGate({ feature, tone = 'light' }: { feature: GatedFeature; tone?: 'light' | 'dark' }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const app = useApp();
  const restorer = useRestorePurchases();
  const dark = tone === 'dark';
  const copy = COPY[feature];
  const goals = app.goalIds.length;

  // Counted each time the locked tab is looked at, not while it sits behind another tab.
  useEffect(() => {
    if (focused) track('gate_shown', { feature });
  }, [focused, feature]);

  return (
    <View
      style={[styles.screen, dark && styles.screenDark, { paddingTop: insets.top + 24 }]}
      testID={`plus-gate-${feature}`}
    >
      <View style={styles.column}>
        <View style={[styles.mark, dark && styles.markDark]}>
          <Ionicons name="sparkles" size={24} color={dark ? colors.ink : colors.white} />
        </View>
        <Text style={[styles.eyebrow, dark && styles.eyebrowDark]}>SCROLLONWARD PLUS</Text>
        <Text accessibilityRole="header" style={[styles.title, dark && styles.textLight]}>
          {copy.title}
        </Text>
        <Text style={[styles.body, dark && styles.bodyDark]}>{copy.body}</Text>
        {goals > 0 ? <Text style={[styles.goals, dark && styles.textLight]}>{goalLine(goals)}</Text> : null}

        <Pressable
          onPress={() => router.push(paywallHref('gate', feature))}
          accessibilityRole="button"
          accessibilityLabel="Start free trial"
          testID="gate-start-trial"
          style={({ pressed }) => [styles.cta, dark && styles.ctaDark, pressed && { opacity: 0.86 }]}
        >
          <Text style={[styles.ctaText, dark && styles.ctaTextDark]}>Start free trial</Text>
        </Pressable>
        <Pressable
          onPress={() => void restorer.restore()}
          disabled={restorer.status === 'busy'}
          accessibilityRole="button"
          accessibilityLabel="Restore purchases"
          accessibilityState={{ busy: restorer.status === 'busy' }}
          hitSlop={6}
          style={styles.restore}
        >
          <Text style={[styles.restoreText, dark && styles.bodyDark]}>
            {restorer.status === 'busy' ? 'Restoring...' : 'Restore purchases'}
          </Text>
        </Pressable>
        {restorer.message ? (
          <Text accessibilityLiveRegion="polite" style={[styles.note, dark && styles.bodyDark]}>
            {restorer.message}
          </Text>
        ) : null}

        <Text style={[styles.free, dark && styles.freeDark]}>Your board, drops and Explore stay free.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24, justifyContent: 'center' },
  screenDark: { backgroundColor: colors.feedBg },
  column: { width: '100%', maxWidth: 440, alignSelf: 'center', alignItems: 'center' },
  mark: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markDark: { backgroundColor: colors.white },
  eyebrow: {
    marginTop: 18,
    fontFamily: fonts.sansSemi,
    fontSize: 11.5,
    letterSpacing: 1.4,
    color: '#8a6a2f',
  },
  eyebrowDark: { color: colors.warm },
  title: {
    marginTop: 8,
    fontFamily: fonts.serif,
    fontSize: 29,
    lineHeight: 34,
    letterSpacing: -0.2,
    textAlign: 'center',
    color: colors.ink,
  },
  textLight: { color: colors.white },
  body: {
    marginTop: 10,
    fontFamily: fonts.sans,
    fontSize: 15.5,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.muted,
  },
  bodyDark: { color: 'rgba(255,255,255,0.74)' },
  goals: {
    marginTop: 12,
    fontFamily: fonts.sansSemi,
    fontSize: 14.5,
    lineHeight: 20,
    textAlign: 'center',
    color: colors.ink,
  },
  cta: {
    marginTop: 24,
    width: '100%',
    height: 56,
    borderRadius: 999,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaDark: { backgroundColor: colors.white },
  ctaText: { fontFamily: fonts.sansSemi, fontSize: 17, color: colors.white },
  ctaTextDark: { color: colors.ink },
  restore: { marginTop: 14, paddingVertical: 6 },
  restoreText: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    lineHeight: 20,
    color: '#5f5b53',
    textDecorationLine: 'underline',
  },
  note: {
    marginTop: 6,
    fontFamily: fonts.sans,
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    color: colors.muted,
  },
  free: {
    marginTop: 22,
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    color: colors.muted,
  },
  freeDark: { color: 'rgba(255,255,255,0.5)' },
});
