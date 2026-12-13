import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';

/**
 * The brand mark on ink. No state, no clock and no storage, so it renders the
 * same in the static web export and on the first client render. The root
 * layout shows it until the stored state has loaded.
 */
export function SplashView({ hint }: { hint?: string }) {
  return (
    <View style={styles.screen}>
      <View style={styles.mark}>
        <Text style={styles.markText}>S</Text>
      </View>
      <Text style={styles.title}>ScrollOnward</Text>
      <Text style={styles.sub}>Scroll toward your 2027</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Splash() {
  const app = useApp();

  useEffect(() => {
    const t = setTimeout(() => app.setPhase('onboarding'), 1600);
    return () => clearTimeout(t);
  }, [app]);

  return (
    <Pressable style={styles.press} onPress={() => app.setPhase('onboarding')}>
      <SplashView hint="Clickable demo with mock data. Tap to start." />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  press: { flex: 1 },
  screen: {
    flex: 1,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    width: 74,
    height: 74,
    borderRadius: 22,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markText: {
    fontFamily: fonts.serifItalic,
    fontSize: 40,
    color: colors.ink,
    fontStyle: 'italic',
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 34,
    color: colors.white,
    marginTop: 18,
  },
  sub: {
    fontSize: 15,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 8,
    fontFamily: fonts.sans,
  },
  hint: {
    position: 'absolute',
    bottom: 40,
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
    fontFamily: fonts.sans,
  },
});
