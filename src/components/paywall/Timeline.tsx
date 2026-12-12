import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/src/theme/colors';

export function Timeline({ days, compact }: { days: number; compact?: boolean }) {
  const rows = [
    ['Today', 'Full access to your board, plan and endless scroll'],
    [`Day ${7 - days}`, 'We remind you that your trial ends soon'],
    ['Day 7', 'Your annual plan starts. Cancel any time before'],
  ];

  return (
    <View style={{ marginVertical: compact ? 18 : 26 }}>
      {rows.map((r, i) => (
        <View key={i} style={styles.row}>
          <View style={styles.rail}>
            <View style={[styles.dot, i === 0 && styles.dotOn]}>
              <Text style={[styles.dotText, i === 0 && styles.dotTextOn]}>{i + 1}</Text>
            </View>
            {i < 2 ? (
              <View style={[styles.line, { minHeight: compact ? 16 : 28 }]} />
            ) : null}
          </View>
          <View style={styles.copy}>
            <Text style={styles.title}>{r[0]}</Text>
            <Text style={styles.body}>{r[1]}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14 },
  rail: { alignItems: 'center' },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotOn: { backgroundColor: colors.ink },
  dotText: { fontSize: 13, fontFamily: fonts.sansBold, color: colors.ink },
  dotTextOn: { color: colors.white },
  line: { width: 2, flex: 1, backgroundColor: colors.line },
  copy: { paddingBottom: 12, flex: 1 },
  title: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.ink },
  body: { color: colors.muted, fontSize: 14, fontFamily: fonts.sans, marginTop: 2 },
});
