import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getGoal } from '@/src/data/goals';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId, PlanItem } from '@/src/types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const FALLBACK_GOALS: GoalId[] = ['tango', 'paris', 'run'];

function B({ children }: { children: React.ReactNode }) {
  return <Text style={styles.bold}>{children}</Text>;
}

/** "Dance tango, Visit Paris and 2 more", with the goal names emphasised. */
function goalList(goalIds: GoalId[]): React.ReactNode {
  const titles = goalIds.map((id) => getGoal(id).title);
  if (titles.length === 1) return <B>{titles[0]}</B>;
  if (titles.length === 2) {
    return (
      <>
        <B>{titles[0]}</B> and <B>{titles[1]}</B>
      </>
    );
  }
  const more = titles.length - 2;
  return (
    <>
      <B>{titles[0]}</B>, <B>{titles[1]}</B> and {more} more
    </>
  );
}

/** Three benefit bullets written from the user's own goals, plan and city. */
export function Benefits({
  goalIds,
  planItems,
  city,
  localCards,
  futureYou,
}: {
  goalIds: GoalId[];
  planItems: PlanItem[];
  city: string;
  localCards: boolean;
  futureYou: boolean;
}) {
  const goals = goalIds.length ? goalIds : FALLBACK_GOALS;
  const firstStep = planItems.find((p) => !p.done);
  const hasLocal = localCards && !!city && city !== 'Other';

  const rows: { icon: IconName; text: React.ReactNode; label: string }[] = [
    {
      icon: 'infinite',
      label: 'An endless scroll for your goals',
      text: <>An endless scroll made for {goalList(goals)}</>,
    },
    {
      icon: 'calendar-clear',
      label: 'A weekly plan',
      text: firstStep ? (
        <>
          A weekly plan, starting with <B>{firstStep.title}</B>
        </>
      ) : (
        <>
          A weekly plan with milestones for{' '}
          <B>{goals.length === 1 ? 'your goal' : `all ${goals.length} goals`}</B>
        </>
      ),
    },
    hasLocal
      ? {
          icon: 'location',
          label: 'Local classes and events',
          text: (
            <>
              Classes, schools and events near <B>{city}</B>
            </>
          ),
        }
      : futureYou
        ? {
            icon: 'sparkles',
            label: 'Future-you images',
            text: (
              <>
                New <B>future-you</B> images that put you inside your goals
              </>
            ),
          }
        : {
            icon: 'notifications',
            label: 'Gentle nudges',
            text: (
              <>
                One gentle nudge a day, and a <B>weekly review</B> every Sunday
              </>
            ),
          },
  ];

  return (
    <View style={styles.list}>
      {rows.map((r) => (
        <View key={r.label} style={styles.row}>
          <View style={styles.icon}>
            <Ionicons name={r.icon} size={15} color="#7a4b00" />
          </View>
          <Text style={styles.text}>{r.text}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 9 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  icon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#ffe9c2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 14.5,
    lineHeight: 20,
    color: '#3d3a34',
    paddingTop: 4,
  },
  bold: { fontFamily: fonts.sansSemi, color: colors.ink },
});
