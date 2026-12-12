import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MasonryBoard } from '@/src/components/board/MasonryBoard';
import { YouMightLove } from '@/src/components/board/YouMightLove';
import { Timeline } from '@/src/components/paywall/Timeline';
import { SoftSwitch } from '@/src/components/ui/primitives';
import { TANGO_MILESTONES, getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import {
  AVOID_OPTIONS,
  FEEL_OPTIONS,
  MORE_OPTIONS,
  REMINDER_TIMES,
  TASTE_OPTIONS,
  TRIAL_REMINDER_DAYS,
  WHY_OPTIONS,
  WIN_OPTIONS,
} from '@/src/data/onboarding';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { ScrollFeel } from '@/src/types';

import {
  BlockHeading,
  Card,
  CheckGlyph,
  ChipWrap,
  Em,
  InputField,
  Lede,
  OptionRow,
  SectionLabel,
  SelectChip,
  Title,
  ob,
} from '../ui';

/** "near Mendoza" when we know the city, "near you" when we do not. */
function nearCity(city: string) {
  const c = city.trim();
  return c ? `near ${c}` : 'near you';
}

export function LoveStep() {
  const app = useApp();
  return (
    <View>
      <Title>
        Your board is <Em>taking shape</Em>
      </Title>
      <Lede>Tap + on anything else you want in 2027.</Lede>
      <MasonryBoard goalIds={app.goalIds} showFutureYou={app.futureYouReady && app.futureYouOn} />
      <BlockHeading>You might love</BlockHeading>
      <YouMightLove
        board={app.goalIds}
        onAdd={(id) => {
          app.addGoal(id);
          app.showToast(`${getGoal(id).title} added`);
        }}
      />
    </View>
  );
}

export function ConfirmStep() {
  const app = useApp();
  return (
    <View>
      <Image source={Images.tangofeet} style={styles.heroImg} contentFit="cover" />
      <View style={{ height: 22 }} />
      <Title size={29}>
        What would make <Em>tango</Em> a win in 2027?
      </Title>
      <View style={styles.options}>
        {WIN_OPTIONS.map((w) => (
          <OptionRow key={w} label={w} on={app.win === w} onPress={() => app.setWin(w)} />
        ))}
      </View>
      <Card tone="yellow" style={styles.switchCard}>
        <Text style={styles.cardText}>
          Show classes and milongas {nearCity(app.city)}. City level only, never GPS.
        </Text>
        <SoftSwitch value={app.localCards} onValueChange={app.setLocalCards} />
      </Card>
    </View>
  );
}

export function WhyStep() {
  const app = useApp();
  return (
    <View style={{ paddingTop: 8 }}>
      <Title>
        Why does <Em>tango</Em> matter to you?
      </Title>
      <Lede>We show this back to you on the hard days.</Lede>
      <View style={styles.options}>
        {WHY_OPTIONS.map((w) => (
          <OptionRow key={w} label={w} on={app.why === w} onPress={() => app.setWhy(w)} />
        ))}
      </View>
      <SectionLabel>Or in your own words</SectionLabel>
      <InputField
        value={app.why}
        onChangeText={app.setWhy}
        multiline
        style={{ minHeight: 84, paddingTop: 14, paddingBottom: 14, textAlignVertical: 'top' }}
      />
    </View>
  );
}

export function BreakdownStep() {
  const app = useApp();
  return (
    <View style={{ paddingTop: 8 }}>
      <Title>Your tango plan</Title>
      <Lede>Win: {app.win.toLowerCase()}.</Lede>
      <Card style={{ marginTop: 26, paddingVertical: 8 }}>
        {TANGO_MILESTONES.map((m, i) => (
          <View key={m[0]} style={styles.mile}>
            <View style={styles.rail}>
              <View style={[styles.railLine, i === 0 && { backgroundColor: 'transparent' }]} />
              <View style={[styles.railDot, i === 0 && styles.railDotOn]} />
              <View
                style={[
                  styles.railLine,
                  i === TANGO_MILESTONES.length - 1 && { backgroundColor: 'transparent' },
                ]}
              />
            </View>
            <View style={styles.mileCopy}>
              <Text style={styles.mileDate}>{m[0].toUpperCase()} 2027</Text>
              <Text style={styles.mileText}>{m[1]}</Text>
            </View>
          </View>
        ))}
      </Card>
      <Card tone="yellow" style={{ marginTop: 14 }}>
        <Text style={styles.cardText}>
          <Text style={{ fontFamily: fonts.sansBold }}>First step this week: </Text>
          book a beginner class, Thursday 20:00 in Godoy Cruz.
        </Text>
      </Card>
    </View>
  );
}

export function PrefsStep() {
  const app = useApp();
  return (
    <View style={{ paddingTop: 8 }}>
      <Title>
        How should your scroll <Em>feel</Em>?
      </Title>
      <Lede>It never ends, so make it yours. No daily limit to set.</Lede>
      <View style={styles.options}>
        {FEEL_OPTIONS.map((w) => (
          <OptionRow
            key={w}
            label={w}
            on={app.feel === w}
            onPress={() => app.setFeel(w as ScrollFeel)}
          />
        ))}
      </View>
      <SectionLabel>Show me more of</SectionLabel>
      <ChipWrap>
        {MORE_OPTIONS.map((w) => (
          <SelectChip
            key={w}
            multi
            label={w}
            on={app.moreOf.includes(w)}
            onPress={() => app.toggleMoreOf(w)}
          />
        ))}
      </ChipWrap>
    </View>
  );
}

export function TastesStep() {
  const app = useApp();
  return (
    <View style={{ paddingTop: 8 }}>
      <Title>
        Which formats help you <Em>most</Em>?
      </Title>
      <ChipWrap center style={{ marginTop: 30, gap: 10 }}>
        {TASTE_OPTIONS.map((w) => (
          <SelectChip
            key={w}
            multi
            label={w}
            on={app.tastes.includes(w)}
            onPress={() => app.toggleTaste(w)}
          />
        ))}
      </ChipWrap>
      <SectionLabel style={{ alignItems: 'center', marginTop: 34 }}>Things to avoid</SectionLabel>
      <ChipWrap center style={{ gap: 10 }}>
        {AVOID_OPTIONS.map((w) => (
          <SelectChip
            key={w}
            multi
            label={w}
            on={app.avoid.includes(w)}
            onPress={() => app.toggleAvoid(w)}
          />
        ))}
      </ChipWrap>
    </View>
  );
}

export function BuildingStep({ onDone }: { onDone: () => void }) {
  const app = useApp();
  const [build, setBuild] = useState(0);

  useEffect(() => {
    let value = 0;
    const t = setInterval(() => {
      value = Math.min(100, value + 4);
      setBuild(value);
      if (value >= 100) {
        clearInterval(t);
        onDone();
      }
    }, 90);
    return () => clearInterval(t);
  }, [onDone]);

  const steps = [
    'Finding beginner tango lessons',
    `Schools ${nearCity(app.city)}`,
    "This week's milongas",
    'Phrases for your Paris café',
    'Easy runs for your 10k',
  ];

  return (
    <View style={{ paddingTop: 20, alignItems: 'center' }}>
      <Title>Building your plan</Title>
      <View style={styles.ringOuter}>
        <View style={[styles.ringProgress, { opacity: 0.12 + (build / 100) * 0.88 }]} />
        <Text style={styles.ringText}>{build}%</Text>
      </View>
      <Card style={{ width: '100%', gap: 14 }}>
        {steps.map((s, i) => {
          const done = build > i * 20 + 10;
          return (
            <View key={s} style={styles.buildRow}>
              <View style={[styles.buildCheck, done && styles.buildCheckOn]}>
                {done ? <CheckGlyph size={10} /> : null}
              </View>
              <Text style={[styles.buildText, !done && { color: '#b5afa3' }]}>{s}</Text>
            </View>
          );
        })}
      </Card>
    </View>
  );
}

export function RemindersStep() {
  const app = useApp();
  return (
    <View style={{ paddingTop: 8 }}>
      <Title>
        We&apos;ll remind you, <Em>promise</Em>
      </Title>
      <Lede>One daily nudge, and a heads up before your trial ends.</Lede>
      <SectionLabel>Daily nudge</SectionLabel>
      <ChipWrap>
        {REMINDER_TIMES.map((t) => (
          <SelectChip key={t} label={t} on={app.remTime === t} onPress={() => app.setRemTime(t)} />
        ))}
      </ChipWrap>
      <SectionLabel>Remind me before the trial ends</SectionLabel>
      <ChipWrap>
        {TRIAL_REMINDER_DAYS.map((d) => (
          <SelectChip
            key={d}
            label={`${d} days before`}
            on={app.remDays === d}
            onPress={() => app.setRemDays(d)}
          />
        ))}
      </ChipWrap>
      <Card style={[styles.switchCard, { marginTop: 28 }]}>
        <Text style={styles.cardText}>Allow notifications (simulated)</Text>
        <SoftSwitch value={app.notif} onValueChange={app.setNotif} />
      </Card>
    </View>
  );
}

export function TrialStep() {
  const app = useApp();
  return (
    <View style={{ paddingTop: 8 }}>
      <Title>How your free trial works</Title>
      <Card style={{ marginTop: 26, paddingBottom: 6 }}>
        <Timeline days={app.remDays} compact />
      </Card>
      <Text style={styles.noPay}>No payment due now</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heroImg: { height: 170, borderRadius: 22, width: '100%' },
  options: { gap: 10, marginTop: 24 },
  switchCard: { marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  cardText: { flex: 1, fontSize: 15, lineHeight: 21, fontFamily: fonts.sans, color: colors.ink },
  mile: { flexDirection: 'row', gap: 14 },
  rail: { width: 14, alignItems: 'center' },
  railLine: { flex: 1, width: 2, backgroundColor: colors.line },
  railDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#cfc9bc',
    backgroundColor: colors.white,
  },
  railDotOn: { borderColor: colors.ink, backgroundColor: colors.ink },
  mileCopy: { flex: 1, paddingVertical: 12 },
  mileDate: { fontSize: 11.5, letterSpacing: 1, fontFamily: fonts.sansSemi, color: colors.muted },
  mileText: { fontSize: 15.5, lineHeight: 21, fontFamily: fonts.sansMedium, color: colors.ink, marginTop: 2 },
  ringOuter: {
    marginVertical: 32,
    width: 164,
    height: 164,
    borderRadius: 82,
    borderWidth: 10,
    borderColor: ob.track,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringProgress: {
    position: 'absolute',
    left: -10,
    right: -10,
    top: -10,
    bottom: -10,
    borderRadius: 82,
    borderWidth: 10,
    borderColor: colors.ink,
  },
  ringText: { fontFamily: fonts.serif, fontSize: 40, color: colors.ink },
  buildRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  buildCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#d9d4c9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buildCheckOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  buildText: { flex: 1, fontSize: 15, fontFamily: fonts.sansMedium, color: colors.ink },
  noPay: { textAlign: 'center', fontFamily: fonts.sansSemi, fontSize: 15, marginTop: 18, color: colors.ink },
});
