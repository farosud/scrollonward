import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/src/theme/colors';

export function PlanCard({
  on,
  onPress,
  title,
  price,
  note,
  badge,
}: {
  on: boolean;
  onPress: () => void;
  title: string;
  price: string;
  note: string;
  badge?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.card, on ? styles.on : styles.off]}
    >
      <View style={styles.radio}>
        {on ? <View style={styles.radioFill} /> : null}
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.note}>{note}</Text>
      </View>
      <Text style={styles.price}>{price}</Text>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    borderRadius: 18,
    backgroundColor: colors.white,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  on: { borderWidth: 2.5, borderColor: colors.ink },
  off: { borderWidth: 1.5, borderColor: colors.line },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 99,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioFill: {
    width: 12,
    height: 12,
    borderRadius: 99,
    backgroundColor: colors.ink,
  },
  copy: { flex: 1 },
  title: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.ink },
  note: { color: colors.muted, fontSize: 13, fontFamily: fonts.sans, marginTop: 2 },
  price: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.ink },
  badge: {
    position: 'absolute',
    right: 14,
    top: -11,
    backgroundColor: colors.warm,
    borderRadius: 99,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 11,
    fontFamily: fonts.sansBold,
    color: colors.ink,
  },
});
