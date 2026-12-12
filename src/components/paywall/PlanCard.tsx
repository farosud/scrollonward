import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/src/theme/colors';

/** Splits "$59.99 / year" into the amount and the period, for display only. */
function splitPrice(price: string): { amount: string; period: string } {
  const [amount, period] = price.split(' / ');
  return period ? { amount, period: `per ${period}` } : { amount: price, period: '' };
}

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
  const { amount, period } = splitPrice(price);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on, checked: on }}
      accessibilityLabel={`${title} plan, ${price}. ${note}${badge ? ` ${badge}.` : ''}`}
      style={({ pressed }) => [
        styles.card,
        on ? styles.on : styles.off,
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={[styles.radio, on && styles.radioOn]}>
        {on ? <Ionicons name="checkmark" size={15} color={colors.white} /> : null}
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.note}>{note}</Text>
      </View>
      <View style={styles.priceCol}>
        <Text style={styles.price}>{amount}</Text>
        {period ? <Text style={styles.period}>{period}</Text> : null}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge.toUpperCase()}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    borderRadius: 20,
    paddingVertical: 13,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 2,
  },
  on: { borderColor: colors.ink, backgroundColor: colors.white },
  off: { borderColor: colors.line, backgroundColor: colors.white },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 99,
    borderWidth: 2,
    borderColor: '#cfc9bc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  copy: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 21, color: colors.ink },
  note: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.sans,
    marginTop: 1,
  },
  priceCol: { alignItems: 'flex-end' },
  price: { fontFamily: fonts.sansBold, fontSize: 17, lineHeight: 22, color: colors.ink },
  period: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.muted,
  },
  badge: {
    position: 'absolute',
    right: 14,
    top: -11,
    backgroundColor: colors.warm,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: 0.5,
    fontFamily: fonts.sansBold,
    color: colors.ink,
  },
});
