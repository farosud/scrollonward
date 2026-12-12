import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/src/components/feed/BottomSheet';
import { Btn, SoftSwitch } from '@/src/components/ui/primitives';
import type { FeedItem } from '@/src/data/feed';
import { getGoal } from '@/src/data/goals';
import { colors, fonts } from '@/src/theme/colors';

/**
 * "Save to my plan": turns a place or an event into this week's step, with an
 * optional reminder. Mock only, nothing is scheduled.
 */
export function PlanSheet({
  item,
  onClose,
  onAdd,
}: {
  item: FeedItem | null;
  onClose: () => void;
  onAdd: (item: FeedItem, remind: boolean) => void;
}) {
  const [shown, setShown] = useState(item);
  const [remind, setRemind] = useState(true);
  if (item && item !== shown) setShown(item);

  const remindLabel = shown?.event
    ? `Remind me ${shown.event.remind}`
    : shown?.place
      ? 'Remind me two hours before'
      : 'Remind me tomorrow evening';

  return (
    <BottomSheet visible={!!item} onClose={onClose}>
      {shown ? (
        <View>
          <Text style={styles.title}>Save to my plan</Text>
          <Text style={styles.sub}>Goal: {getGoal(shown.goal).title}</Text>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{shown.planTitle}</Text>
              <Text style={styles.rowSub}>Becomes this week&apos;s step</Text>
            </View>
            <View style={styles.check}>
              <Ionicons name="checkmark" size={16} color={colors.white} />
            </View>
          </View>

          <View style={styles.row}>
            <Ionicons name="notifications-outline" size={19} color={colors.ink} />
            <Text style={[styles.rowLabel, { flex: 1 }]}>{remindLabel}</Text>
            <SoftSwitch value={remind} onValueChange={setRemind} />
          </View>

          <View style={{ marginTop: 22 }}>
            <Btn label="Add to plan" onPress={() => onAdd(shown, remind)} />
          </View>
          <Text style={styles.foot}>You can change or remove it any time in Plan.</Text>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.serif, fontSize: 27, color: colors.ink },
  sub: { fontFamily: fonts.sans, fontSize: 14.5, color: colors.muted, marginTop: 4 },
  row: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 62,
  },
  rowTitle: { fontFamily: fonts.sansSemi, fontSize: 15.5, color: colors.ink },
  rowSub: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.muted, marginTop: 2 },
  rowLabel: { fontFamily: fonts.sans, fontSize: 15, color: colors.ink },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foot: {
    textAlign: 'center',
    marginTop: 12,
    fontFamily: fonts.sans,
    fontSize: 12.5,
    color: colors.muted,
  },
});
