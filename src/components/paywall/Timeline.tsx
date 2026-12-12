import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/src/theme/colors';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * Three step free-trial timeline: Today, the reminder day, and the billing day.
 *
 * `days` is how many days before the trial ends the reminder is sent (the user
 * picks 2 or 3 in onboarding). `trialDays` defaults to the 7-day annual trial.
 */
export function Timeline({
  days,
  compact,
  trialDays = 7,
  priceLabel,
  planName = 'annual',
}: {
  days: number;
  compact?: boolean;
  trialDays?: number;
  priceLabel?: string;
  planName?: string;
}) {
  const reminderDay = Math.min(trialDays - 1, Math.max(2, trialDays - days));

  const rows: { icon: IconName; title: string; body: string }[] = [
    {
      icon: 'lock-open',
      title: 'Today',
      body: 'Full access to your board, plan and endless scroll',
    },
    {
      icon: 'notifications',
      title: `Day ${reminderDay}`,
      body: 'We remind you that your trial ends soon',
    },
    {
      icon: 'card',
      title: `Day ${trialDays}`,
      body: priceLabel
        ? `Your ${planName} plan starts, billed ${priceLabel}. Cancel any time before and pay nothing`
        : `Your ${planName} plan starts. Cancel any time before then and pay nothing`,
    },
  ];

  const dot = compact ? 28 : 34;

  return (
    <View
      style={{ marginVertical: compact ? 0 : 26 }}
      accessibilityLabel={`How your free trial works: ${rows
        .map((r) => `${r.title}, ${r.body}`)
        .join('. ')}`}
    >
      {rows.map((r, i) => {
        const last = i === rows.length - 1;
        return (
          <View key={r.title} style={[styles.row, { gap: compact ? 12 : 14 }]}>
            <View style={styles.rail}>
              <View
                style={[
                  styles.dot,
                  { width: dot, height: dot },
                  i === 0 ? styles.dotOn : styles.dotOff,
                ]}
              >
                <Ionicons
                  name={r.icon}
                  size={compact ? 13 : 15}
                  color={i === 0 ? colors.white : colors.ink}
                />
              </View>
              {!last ? <View style={styles.line} /> : null}
            </View>
            <View
              style={[
                styles.copy,
                { paddingBottom: last ? 0 : compact ? 12 : 22, minHeight: dot },
              ]}
            >
              <Text style={[styles.title, compact && styles.titleCompact]}>{r.title}</Text>
              <Text style={[styles.body, compact && styles.bodyCompact]}>{r.body}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  rail: { alignItems: 'center' },
  dot: {
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotOn: { backgroundColor: colors.ink },
  dotOff: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  line: {
    width: 2,
    flex: 1,
    minHeight: 8,
    marginVertical: 3,
    borderRadius: 2,
    backgroundColor: colors.line,
  },
  copy: { flex: 1, justifyContent: 'flex-start' },
  title: {
    fontFamily: fonts.sansBold,
    fontSize: 16,
    lineHeight: 21,
    color: colors.ink,
  },
  titleCompact: { fontSize: 14.5, lineHeight: 19 },
  body: {
    color: colors.muted,
    fontSize: 14.5,
    lineHeight: 20,
    fontFamily: fonts.sans,
    marginTop: 2,
  },
  bodyCompact: { fontSize: 13, lineHeight: 18, marginTop: 1 },
});
