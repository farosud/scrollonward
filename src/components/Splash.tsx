import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';

export function Splash() {
  const app = useApp();

  useEffect(() => {
    const t = setTimeout(() => app.setPhase('onboarding'), 1600);
    return () => clearTimeout(t);
  }, [app]);

  return (
    <Pressable style={styles.screen} onPress={() => app.setPhase('onboarding')}>
      <View style={styles.mark}>
        <Text style={styles.markText}>S</Text>
      </View>
      <Text style={styles.title}>ScrollOnward</Text>
      <Text style={styles.sub}>Scroll toward your 2027</Text>
      <Text style={styles.hint}>Clickable demo with mock data. Tap to start.</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
