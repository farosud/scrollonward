import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlusGate } from '@/src/components/paywall/PlusGate';
import { Toast } from '@/src/components/ui/primitives';
import { TYPE_LABEL } from '@/src/data/content';
import { TANGO_MILESTONES, genericMilestones, getGoal } from '@/src/data/goals';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId, PlanItem } from '@/src/types';

/** A small, concrete first step per goal, offered when a goal has nothing planned yet. */
const FIRST_STEP: Record<GoalId, string> = {
  tango: 'Take your first tango class',
  paris: 'Price spring flights to Paris',
  french: 'Learn 5 phrases for a Paris café',
  run: 'Walk-run 20 minutes, 3 times this week',
  calm: 'Sit for 5 minutes after your coffee',
  hike: 'Pick a day hike near Mendoza',
  pottery: 'Find a pottery class nearby',
  cook: 'Cook one new dinner this week',
  read: 'Read 20 pages tonight',
  bando: 'Listen to 3 bandoneon classics',
};

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Week = { number: number; label: string; days: number[]; todayIndex: number };

function weekOf(now: Date): Week {
  const todayIndex = (now.getDay() + 6) % 7; // Monday first
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - todayIndex);
  const dates = DAY_LETTERS.map(
    (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i),
  );
  const sunday = dates[6];
  // ISO week number: the week that holds this week's Thursday.
  const thursday = dates[3];
  const jan1 = new Date(thursday.getFullYear(), 0, 1);
  const number = Math.ceil(((thursday.getTime() - jan1.getTime()) / 86400000 + 1) / 7);
  const label =
    monday.getMonth() === sunday.getMonth()
      ? `${MONTHS[monday.getMonth()]} ${monday.getDate()} to ${sunday.getDate()}`
      : `${MONTHS[monday.getMonth()]} ${monday.getDate()} to ${MONTHS[sunday.getMonth()]} ${sunday.getDate()}`;
  return { number, label, days: dates.map((d) => d.getDate()), todayIndex };
}

let cachedWeek: { day: string; week: Week } | null = null;

/** Today's week, cached per calendar day so the snapshot stays referentially stable. */
function currentWeek(): Week {
  const now = new Date();
  const day = now.toDateString();
  if (cachedWeek?.day !== day) cachedWeek = { day, week: weekOf(now) };
  return cachedWeek.week;
}

const subscribeNever = () => () => undefined;

function milestonesFor(id: GoalId): [string, string][] {
  return id === 'tango' ? TANGO_MILESTONES : genericMilestones(getGoal(id).title);
}

export default function PlanScreen() {
  const app = useApp();
  // The weekly plan is part of Plus. Free users get a calm way in, not a dead end.
  if (!app.can('plan')) return <PlusGate feature="plan" />;
  return <Plan />;
}

function Plan() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const app = useApp();

  // The date is only read on the client, so the statically exported page hydrates cleanly.
  const week = useSyncExternalStore(subscribeNever, currentWeek, () => null);

  // Milestone ticks are a local, per-session sketch of progress.
  const [milesDone, setMilesDone] = useState<Record<string, boolean>>({});
  const [openGoal, setOpenGoal] = useState<GoalId | null | undefined>(undefined);

  const goalIds = app.goalIds;
  const hasGoals = goalIds.length > 0;
  const expanded = openGoal === undefined ? goalIds[0] ?? null : openGoal;

  const steps = app.planItems;
  const doneN = steps.filter((p) => p.done).length;
  const pct = steps.length ? Math.round((doneN / steps.length) * 100) : 0;
  const sortedSteps = useMemo(
    () => [...steps.filter((p) => !p.done), ...steps.filter((p) => p.done)],
    [steps],
  );

  const suggestions = goalIds
    .filter((g) => !steps.some((p) => p.goal === g))
    .map<PlanItem>((g) => ({ id: `first-${g}`, title: FIRST_STEP[g], goal: g, done: false }));

  const toggleStep = (id: string) =>
    app.setPlanItems((ps) => ps.map((x) => (x.id === id ? { ...x, done: !x.done } : x)));

  const removeStep = (id: string) => {
    app.setPlanItems((ps) => ps.filter((x) => x.id !== id));
    app.showToast('Removed from this week');
  };

  const firstGoalTitle = getGoal(goalIds[0] ?? 'tango').title.toLowerCase();

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 20, paddingBottom: 36 },
        ]}
      >
        <View style={styles.column}>
          <Text style={styles.eyebrow}>
            {week ? `WEEK ${week.number} · ${week.label.toUpperCase()}` : 'YOUR PLAN'}
          </Text>
          <Text accessibilityRole="header" style={styles.title}>
            This week
          </Text>

          {/* Week summary */}
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <View style={{ flex: 1 }}>
                {steps.length ? (
                  <Text style={styles.heroBig}>
                    {doneN} <Text style={styles.heroOf}>of {steps.length}</Text>
                  </Text>
                ) : (
                  <Text style={styles.heroBig}>A fresh week</Text>
                )}
                <Text style={styles.heroLabel}>
                  {steps.length
                    ? `${steps.length === 1 ? 'step done' : 'steps done'} · ${app.saved.length} saved`
                    : 'No steps planned yet'}
                </Text>
              </View>
              {steps.length ? (
                <View style={styles.heroPct}>
                  <Text style={styles.heroPctText}>{pct}%</Text>
                </View>
              ) : null}
            </View>
            <View
              style={styles.heroTrack}
              accessibilityRole="progressbar"
              accessibilityLabel="Steps done this week"
              accessibilityValue={{ min: 0, max: 100, now: pct }}
            >
              {steps.length ? (
                <View style={[styles.heroFill, { width: `${Math.max(pct, 3)}%` }]} />
              ) : null}
            </View>
            <View style={styles.days}>
              {DAY_LETTERS.map((d, i) => {
                const today = week?.todayIndex === i;
                const past = week ? i < week.todayIndex : false;
                return (
                  <View key={i} style={styles.day}>
                    <Text style={[styles.dayLetter, today && styles.dayLetterOn]}>{d}</Text>
                    <View style={[styles.dayDot, today && styles.dayDotOn]}>
                      <Text
                        style={[
                          styles.dayNum,
                          past && styles.dayNumPast,
                          today && styles.dayNumOn,
                        ]}
                      >
                        {week ? week.days[i] : ''}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Empty state */}
          {!hasGoals ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <Ionicons name="sparkles" size={22} color="#7a4b00" />
              </View>
              <Text style={styles.emptyTitle}>Your plan starts with a goal</Text>
              <Text style={styles.emptyBody}>
                Add a dream to your 2027 board and we turn it into milestones and a first
                step for this week.
              </Text>
              <Pressable
                onPress={() => router.push('/(tabs)/profile')}
                accessibilityRole="button"
                accessibilityLabel="Add a goal to your board"
                style={({ pressed }) => [styles.emptyBtn, pressed && { opacity: 0.85 }]}
              >
                <Ionicons name="add" size={18} color={colors.white} />
                <Text style={styles.emptyBtnText}>Add a goal</Text>
              </Pressable>
            </View>
          ) : null}

          {/* Next steps */}
          {steps.length || suggestions.length ? (
            <>
              <SectionHeader
                title="Next steps"
                meta={steps.length ? `${steps.length - doneN} to go` : undefined}
              />
              <View style={styles.list}>
                {sortedSteps.map((p) => (
                  <View key={p.id} style={[styles.step, p.done && styles.stepDone]}>
                    <Pressable
                      onPress={() => toggleStep(p.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: p.done }}
                      accessibilityLabel={`${p.title}, for ${getGoal(p.goal).title}`}
                      style={styles.stepMain}
                    >
                      <View style={[styles.check, p.done && styles.checkOn]}>
                        {p.done ? (
                          <Ionicons name="checkmark" size={16} color={colors.white} />
                        ) : null}
                      </View>
                      <View style={styles.stepCopy}>
                        <Text style={[styles.stepTitle, p.done && styles.stepTitleDone]}>
                          {p.title}
                        </Text>
                        <GoalTag id={p.goal} />
                      </View>
                    </Pressable>
                    <Pressable
                      onPress={() => removeStep(p.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${p.title} from this week`}
                      hitSlop={8}
                      style={styles.stepRemove}
                    >
                      <Ionicons name="close" size={16} color="#8a857b" />
                    </Pressable>
                  </View>
                ))}

                {suggestions.map((s) => (
                  <View key={s.id} style={styles.suggest}>
                    <View style={styles.suggestIcon}>
                      <Ionicons name="bulb" size={15} color="#7a4b00" />
                    </View>
                    <View style={styles.stepCopy}>
                      <Text style={styles.suggestLabel}>FIRST STEP</Text>
                      <Text style={styles.stepTitle}>{s.title}</Text>
                      <GoalTag id={s.goal} />
                    </View>
                    <Pressable
                      onPress={() => {
                        app.addToPlan(s);
                        app.showToast("Added to this week's plan");
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Add ${s.title} to this week`}
                      style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.85 }]}
                    >
                      <Ionicons name="add" size={16} color={colors.white} />
                      <Text style={styles.addBtnText}>Add</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {/* Goals and milestones */}
          {hasGoals ? (
            <>
              <SectionHeader
                title="Goals & milestones"
                meta={`${goalIds.length} ${goalIds.length === 1 ? 'goal' : 'goals'}`}
              />
              <View style={styles.list}>
                {goalIds.map((gid) => {
                  const g = getGoal(gid);
                  const miles = milestonesFor(gid);
                  const goalSteps = steps.filter((p) => p.goal === gid);
                  const stepsDone = goalSteps.filter((p) => p.done).length;
                  const milesDoneN = miles.filter((_, i) => milesDone[`${gid}-${i}`]).length;
                  const total = miles.length + goalSteps.length;
                  const progress = total
                    ? Math.round(((milesDoneN + stepsDone) / total) * 100)
                    : 0;
                  const current = Math.min(milesDoneN + 1, miles.length);
                  const nextIndex = miles.findIndex((_, i) => !milesDone[`${gid}-${i}`]);
                  const isOpen = expanded === gid;
                  const useFy = app.futureYouReady && app.futureYouOn && !!g.fy;

                  return (
                    <View key={gid} style={styles.goalCard}>
                      <Pressable
                        onPress={() => setOpenGoal(isOpen ? null : gid)}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: isOpen }}
                        accessibilityLabel={`${g.title}, ${progress} percent. ${
                          isOpen ? 'Hide' : 'Show'
                        } milestones`}
                        style={styles.goalHead}
                      >
                        <Image
                          source={useFy && g.fy ? g.fy : g.img}
                          style={styles.goalThumb}
                          contentFit="cover"
                        />
                        <View style={styles.goalCopy}>
                          <Text style={styles.goalTitle} numberOfLines={1}>
                            {g.title}
                          </Text>
                          <Text style={styles.goalMeta} numberOfLines={1}>
                            {progress === 0
                              ? `${g.area} · Nothing done yet`
                              : `${g.area} · Milestone ${current} of ${miles.length}`}
                          </Text>
                          <View
                            style={styles.track}
                            accessibilityRole="progressbar"
                            accessibilityValue={{ min: 0, max: 100, now: progress }}
                          >
                            <View
                              style={[
                                styles.fill,
                                progress === 0 && styles.fillIdle,
                                { width: `${Math.max(progress, 6)}%` },
                              ]}
                            />
                          </View>
                        </View>
                        <View style={styles.goalSide}>
                          <Text style={styles.goalPct}>{progress}%</Text>
                          <Ionicons
                            name={isOpen ? 'chevron-up' : 'chevron-down'}
                            size={18}
                            color="#8a857b"
                          />
                        </View>
                      </Pressable>

                      {isOpen ? (
                        <View style={styles.goalBody}>
                          {gid === 'tango' && app.why ? (
                            <View style={styles.why}>
                              <Text style={styles.whyLabel}>YOUR WHY</Text>
                              <Text style={styles.whyText}>“{app.why}”</Text>
                            </View>
                          ) : null}

                          <Text style={styles.milesLabel}>MILESTONES FOR 2027</Text>
                          {miles.map((m, i) => {
                            const key = `${gid}-${i}`;
                            const done = !!milesDone[key];
                            const isNext = i === nextIndex;
                            const last = i === miles.length - 1;
                            return (
                              <Pressable
                                key={key}
                                onPress={() =>
                                  setMilesDone((s) => ({ ...s, [key]: !s[key] }))
                                }
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: done }}
                                accessibilityLabel={`${m[0]} milestone: ${m[1]}`}
                                style={styles.mile}
                              >
                                <View style={styles.mileRail}>
                                  <View
                                    style={[
                                      styles.mileDot,
                                      isNext && styles.mileDotNext,
                                      done && styles.mileDotDone,
                                    ]}
                                  >
                                    {done ? (
                                      <Ionicons
                                        name="checkmark"
                                        size={13}
                                        color={colors.white}
                                      />
                                    ) : isNext ? (
                                      <View style={styles.mileDotCore} />
                                    ) : null}
                                  </View>
                                  {!last ? <View style={styles.mileLine} /> : null}
                                </View>
                                <View style={[styles.mileCopy, last && { paddingBottom: 0 }]}>
                                  <Text
                                    style={[styles.mileText, done && styles.mileTextDone]}
                                  >
                                    {m[1]}
                                  </Text>
                                  <Text style={styles.mileDate}>
                                    {m[0]} 2027{isNext ? ' · Up next' : ''}
                                  </Text>
                                </View>
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}

          {/* Saved */}
          <SectionHeader
            title="Saved"
            meta={app.saved.length ? `${app.saved.length}` : undefined}
          />
          {app.saved.length ? (
            <View style={styles.list}>
              {app.saved.map((s) => (
                <View key={s.id} style={styles.saved}>
                  <Image source={s.img} style={styles.savedImg} contentFit="cover" />
                  <View style={styles.savedCopy}>
                    <Text style={styles.savedTitle} numberOfLines={2}>
                      {s.title}
                    </Text>
                    <Text style={styles.savedMeta} numberOfLines={1}>
                      {TYPE_LABEL[s.type]} · {getGoal(s.goal).title}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => app.toggleSave(s)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${s.title} from saved`}
                    hitSlop={8}
                    style={styles.savedRemove}
                  >
                    <Ionicons name="bookmark" size={18} color={colors.ink} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.savedEmpty}>
              <Ionicons name="bookmark-outline" size={20} color="#8a857b" />
              <Text style={styles.savedEmptyText}>
                Tap Save on a card in the scroll and it lands here.
              </Text>
            </View>
          )}

          {/* Weekly review */}
          <SectionHeader title="Weekly review" />
          <View style={styles.review}>
            <View style={styles.reviewHead}>
              <View style={styles.reviewIcon}>
                <Ionicons name="moon" size={15} color="#7a4b00" />
              </View>
              <Text style={styles.reviewTitle}>Sunday check-in</Text>
              <View style={styles.demoPill}>
                <Text style={styles.demoPillText}>DEMO</Text>
              </View>
            </View>
            <Text style={styles.reviewBody}>
              {hasGoals
                ? `You moved closer to ${firstGoalTitle}. ${doneN} of ${steps.length} steps done and ${app.saved.length} cards saved. Next week: more beginner lessons, and keep the local picks.`
                : 'Once you have a goal, Sunday evening shows what moved, what stalled, and one choice for next week.'}
            </Text>
          </View>
        </View>
      </ScrollView>
      <Toast message={app.toast} />
    </View>
  );
}

function SectionHeader({ title, meta }: { title: string; meta?: string }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {meta ? <Text style={styles.sectionMeta}>{meta}</Text> : null}
    </View>
  );
}

function GoalTag({ id }: { id: GoalId }) {
  return (
    <View style={styles.tag}>
      <View style={styles.tagDot} />
      <Text style={styles.tagText} numberOfLines={1}>
        {getGoal(id).title}
      </Text>
    </View>
  );
}

const WARM_TEXT = '#7a4b00';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 18 },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  eyebrow: {
    fontFamily: fonts.sansSemi,
    fontSize: 12,
    letterSpacing: 1.2,
    color: colors.muted,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -0.3,
    color: colors.ink,
    marginTop: 4,
  },

  hero: {
    marginTop: 16,
    backgroundColor: colors.ink,
    borderRadius: 26,
    padding: 18,
    boxShadow: '0px 12px 28px rgba(20,20,20,0.16)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'center' },
  heroBig: {
    fontFamily: fonts.serif,
    fontSize: 36,
    lineHeight: 42,
    color: colors.white,
  },
  heroOf: { fontFamily: fonts.serifItalic, fontSize: 24, color: '#d9d4c9' },
  heroLabel: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 19,
    color: '#cfcac0',
    marginTop: 2,
  },
  heroPct: {
    backgroundColor: colors.warm,
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  heroPctText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.ink },
  heroTrack: {
    height: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.16)',
    marginTop: 14,
    overflow: 'hidden',
  },
  heroFill: { height: 8, borderRadius: 8, backgroundColor: colors.warm },
  days: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  day: { alignItems: 'center', gap: 6, flex: 1 },
  dayLetter: { fontFamily: fonts.sansMedium, fontSize: 11.5, color: '#b5b0a6' },
  dayLetterOn: { color: colors.warm, fontFamily: fonts.sansBold },
  dayDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  dayDotOn: { backgroundColor: colors.warm },
  dayNum: { fontFamily: fonts.sansSemi, fontSize: 13.5, color: colors.white },
  dayNumPast: { color: '#b5b0a6' },
  dayNumOn: { color: colors.ink, fontFamily: fonts.sansBold },

  section: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 28,
    marginBottom: 12,
  },
  sectionTitle: { fontFamily: fonts.serif, fontSize: 25, lineHeight: 30, color: colors.ink },
  sectionMeta: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.muted },
  list: { gap: 10 },

  step: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
  },
  stepDone: { backgroundColor: '#f5f2ea' },
  stepMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingLeft: 14,
  },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.ink },
  stepCopy: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 6 },
  stepTitle: {
    fontFamily: fonts.sansSemi,
    fontSize: 15.5,
    lineHeight: 21,
    color: colors.ink,
  },
  stepTitleDone: { textDecorationLine: 'line-through', color: colors.muted },
  stepRemove: {
    width: 44,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#f3efe6',
    borderRadius: 99,
    paddingHorizontal: 9,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  tagDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#e08a00' },
  tagText: {
    flexShrink: 1,
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    color: '#55514a',
  },
  suggest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.softYellow,
    borderWidth: 1,
    borderColor: '#f1dfaa',
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  suggestIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#ffe3a8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 10.5,
    letterSpacing: 0.8,
    color: WARM_TEXT,
    marginBottom: -2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.ink,
    borderRadius: 99,
    paddingLeft: 10,
    paddingRight: 14,
    minHeight: 36,
  },
  addBtnText: { fontFamily: fonts.sansSemi, fontSize: 13.5, color: colors.white },

  goalCard: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 22,
    overflow: 'hidden',
  },
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  goalThumb: { width: 60, height: 60, borderRadius: 16 },
  goalCopy: { flex: 1, minWidth: 0 },
  goalTitle: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 21, color: colors.ink },
  goalMeta: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 1,
  },
  track: {
    height: 6,
    borderRadius: 6,
    backgroundColor: '#ebe6db',
    marginTop: 8,
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: 6, backgroundColor: colors.ink },
  fillIdle: { backgroundColor: '#cfc9bc' },
  goalSide: { alignItems: 'flex-end', gap: 6, paddingLeft: 2 },
  goalPct: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.ink },
  goalBody: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 16,
  },
  why: {
    backgroundColor: colors.softYellow,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  whyLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 10.5,
    letterSpacing: 0.9,
    color: WARM_TEXT,
  },
  whyText: {
    fontFamily: fonts.serifItalic,
    fontStyle: 'italic',
    fontSize: 18,
    lineHeight: 24,
    color: colors.ink,
    marginTop: 4,
  },
  milesLabel: {
    fontFamily: fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 1,
    color: colors.muted,
    marginBottom: 12,
  },
  mile: { flexDirection: 'row', gap: 12 },
  mileRail: { alignItems: 'center', width: 24 },
  mileDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#d6d0c3',
    backgroundColor: '#f3efe6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mileDotNext: { borderColor: colors.ink, backgroundColor: colors.white },
  mileDotDone: { borderColor: colors.ink, backgroundColor: colors.ink },
  mileDotCore: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ink },
  mileLine: { width: 2, flex: 1, minHeight: 10, backgroundColor: '#e3ded2' },
  mileCopy: { flex: 1, paddingBottom: 14 },
  mileText: { fontFamily: fonts.sansSemi, fontSize: 15, lineHeight: 20, color: colors.ink },
  mileTextDone: { textDecorationLine: 'line-through', color: colors.muted },
  mileDate: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 1,
  },

  saved: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
    padding: 8,
  },
  savedImg: { width: 60, height: 60, borderRadius: 14 },
  savedCopy: { flex: 1, minWidth: 0 },
  savedTitle: {
    fontSize: 14.5,
    lineHeight: 19,
    fontFamily: fonts.sansSemi,
    color: colors.ink,
  },
  savedMeta: {
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 2,
    fontFamily: fonts.sans,
  },
  savedRemove: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f3efe6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  savedEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#d9d4c9',
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  savedEmptyText: {
    flex: 1,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.sans,
  },

  review: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 22,
    padding: 16,
  },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#ffe9c2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewTitle: { flex: 1, fontFamily: fonts.sansBold, fontSize: 15.5, color: colors.ink },
  demoPill: {
    backgroundColor: '#f3efe6',
    borderRadius: 99,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  demoPillText: {
    fontFamily: fonts.sansBold,
    fontSize: 10,
    letterSpacing: 0.8,
    color: '#6f6b63',
  },
  reviewBody: {
    marginTop: 10,
    fontSize: 14.5,
    lineHeight: 21,
    color: '#45423c',
    fontFamily: fonts.sans,
  },

  emptyCard: {
    marginTop: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 24,
    paddingVertical: 26,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#ffe9c2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.serif,
    fontSize: 24,
    lineHeight: 29,
    color: colors.ink,
    textAlign: 'center',
    marginTop: 14,
  },
  emptyBody: {
    fontFamily: fonts.sans,
    fontSize: 14.5,
    lineHeight: 21,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  emptyBtn: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.ink,
    borderRadius: 99,
    minHeight: 48,
    paddingLeft: 18,
    paddingRight: 22,
  },
  emptyBtnText: { fontFamily: fonts.sansSemi, fontSize: 15.5, color: colors.white },
});
