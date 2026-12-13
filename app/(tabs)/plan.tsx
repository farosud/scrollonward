import { Image } from 'expo-image';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TYPE_LABEL } from '@/src/data/content';
import { TANGO_MILESTONES, getGoal } from '@/src/data/goals';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';

export default function PlanScreen() {
  const insets = useSafeAreaInsets();
  const app = useApp();
  const doneN = app.planItems.filter((p) => p.done).length;

  return (
    <ScrollView
      style={[styles.screen, { paddingTop: insets.top + 8 }]}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
    >
      <Text style={styles.title}>This week</Text>
      <Text style={styles.sub}>
        {doneN} of {app.planItems.length} steps done · {app.saved.length} saved
      </Text>

      <View style={{ gap: 8, marginTop: 14 }}>
        {app.planItems.map((p) => (
          <Pressable
            key={p.id}
            onPress={() =>
              app.setPlanItems((ps) =>
                ps.map((x) => (x.id === p.id ? { ...x, done: !x.done } : x)),
              )
            }
            style={styles.row}
          >
            <View style={[styles.check, p.done && styles.checkOn]}>
              {p.done ? <Text style={{ color: '#fff', fontSize: 12 }}>✓</Text> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.rowTitle,
                  p.done && { textDecorationLine: 'line-through', color: colors.muted },
                ]}
              >
                {p.title}
              </Text>
              <Text style={styles.rowMeta}>{getGoal(p.goal).title}</Text>
            </View>
          </Pressable>
        ))}
      </View>

      <Text style={styles.section}>Goals & milestones</Text>
      {(app.goalIds.length ? app.goalIds : (['tango'] as const)).map((gid) => {
        const g = getGoal(gid);
        const miles = gid === 'tango' ? TANGO_MILESTONES : [
          ['Jan', `First step for ${g.title.toLowerCase()}`],
          ['Jun', 'Halfway'],
          ['Dec', `${g.title}, done`],
        ];
        return (
          <View key={gid} style={styles.goalCard}>
            <Text style={styles.goalTitle}>{g.title}</Text>
            {gid === 'tango' ? (
              <Text style={styles.why}>
                <Text style={{ fontFamily: fonts.sansBold }}>Why: </Text>
                {app.why}
              </Text>
            ) : null}
            {miles.map((m) => (
              <View key={m[0] + m[1]} style={styles.mile}>
                <Text style={styles.mileDate}>{m[0]}</Text>
                <Text style={styles.mileText}>{m[1]}</Text>
              </View>
            ))}
          </View>
        );
      })}

      <Text style={styles.section}>Saved</Text>
      {app.saved.length ? (
        <View style={{ gap: 8, marginTop: 10 }}>
          {app.saved.map((s) => (
            <View key={s.id} style={styles.saved}>
              <Image
                source={s.img}
                style={{ width: 56, height: 56, borderRadius: 10 }}
                contentFit="cover"
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.savedTitle} numberOfLines={1}>
                  {s.title}
                </Text>
                <Text style={styles.rowMeta}>
                  {TYPE_LABEL[s.type]} · {getGoal(s.goal).title}
                </Text>
              </View>
              <Pressable onPress={() => app.toggleSave(s)}>
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>
          Tap Save on a card in the scroll and it lands here.
        </Text>
      )}

      <Text style={styles.section}>Weekly review</Text>
      <View style={styles.review}>
        <Text style={styles.reviewTitle}>Sunday check-in (demo)</Text>
        <Text style={styles.reviewBody}>
          You moved closer to dance tango. Saved {app.saved.length} cards. Next week: more
          beginner lessons, keep local milongas.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { fontFamily: fonts.serif, fontSize: 30, color: colors.ink },
  sub: { color: colors.muted, fontSize: 14, marginTop: 4, fontFamily: fonts.sans },
  row: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.ink },
  rowTitle: { fontSize: 15, fontFamily: fonts.sans, color: colors.ink },
  rowMeta: { fontSize: 12, color: colors.muted, marginTop: 2, fontFamily: fonts.sans },
  section: {
    fontFamily: fonts.serif,
    fontSize: 24,
    marginTop: 24,
    color: colors.ink,
  },
  goalCard: {
    marginTop: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    padding: 14,
    gap: 8,
  },
  goalTitle: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.ink },
  why: {
    backgroundColor: colors.softYellow,
    borderRadius: 12,
    padding: 10,
    fontSize: 14,
    fontFamily: fonts.sans,
    color: colors.ink,
  },
  mile: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  mileDate: {
    width: 36,
    fontSize: 12,
    fontFamily: fonts.sansBold,
    color: colors.muted,
  },
  mileText: { flex: 1, fontSize: 14, fontFamily: fonts.sans, color: colors.ink },
  saved: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 8,
  },
  savedTitle: { fontSize: 14.5, fontFamily: fonts.sansSemi, color: colors.ink },
  remove: { fontSize: 13, color: colors.muted, padding: 8, fontFamily: fonts.sans },
  empty: { color: colors.muted, fontSize: 14, marginTop: 8, fontFamily: fonts.sans },
  review: {
    marginTop: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    padding: 16,
  },
  reviewTitle: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.ink },
  reviewBody: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
    color: '#45423c',
    fontFamily: fonts.sans,
  },
});
