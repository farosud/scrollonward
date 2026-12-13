import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/src/components/feed/BottomSheet';
import { MiniMap } from '@/src/components/feed/MiniMap';
import {
  Avatar,
  CORAL,
  PressableScale,
  Scrim,
  TYPE_META,
  type IconName,
} from '@/src/components/feed/ui';
import { Btn } from '@/src/components/ui/primitives';
import type { FeedItem } from '@/src/data/feed';
import { getGoal } from '@/src/data/goals';
import { placeFacts } from '@/src/domain';
import { colors, fonts } from '@/src/theme/colors';

function InfoRow({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={16} color={colors.ink} />
      </View>
      <Text style={styles.infoText}>{text}</Text>
    </View>
  );
}

/**
 * Card detail (mockup 08): hero, title, source line, the "helps your goal"
 * box, a short version and actions. Used by Explore and by the feed.
 */
export function CardDetailSheet({
  item,
  saved,
  planned,
  onClose,
  onSave,
  onPlan,
  onOpenFeed,
}: {
  item: FeedItem | null;
  saved: boolean;
  planned: boolean;
  onClose: () => void;
  onSave: (item: FeedItem) => void;
  onPlan: (item: FeedItem) => void;
  /** Optional: jump to this goal in the endless feed. */
  onOpenFeed?: (item: FeedItem) => void;
}) {
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);

  const c = shown;
  const g = c ? getGoal(c.goal) : null;
  const isVideo = c?.type === 'lesson' || c?.type === 'creator' || c?.type === 'adjacent';
  const isQuote = c?.type === 'tidbit';
  const steps = c?.tipDetails ? c.tipDetails.map((t) => `${t.title} ${t.detail}`) : (c?.takeaways ?? []);
  // Distance and rating rows show only when the source gave them.
  const facts = placeFacts(c?.place);

  return (
    <BottomSheet visible={!!item} onClose={onClose} flush>
      {c && g ? (
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 6 }}
        >
          <View style={styles.hero}>
            {c.type === 'school' ? (
              <MiniMap style={styles.heroMap} />
            ) : (
              <>
                <Image source={c.img} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
                <Scrim
                  style={StyleSheet.absoluteFill}
                  stops={['rgba(250,248,244,0) 45%', 'rgba(250,248,244,0.85) 86%', colors.bg]}
                />
              </>
            )}
            {isVideo ? (
              <View style={styles.play}>
                <Ionicons name="play" size={26} color={colors.ink} style={{ marginLeft: 3 }} />
              </View>
            ) : null}
            <PressableScale onPress={onClose} accessibilityLabel="Close" style={styles.close} hitSlop={8}>
              <Ionicons name="chevron-down" size={20} color={colors.ink} />
            </PressableScale>
            <View style={styles.typeTag}>
              <Ionicons name={TYPE_META[c.type].icon} size={12} color={colors.white} />
              <Text style={styles.typeTagText}>{c.kicker.toUpperCase()}</Text>
            </View>
          </View>

          <View style={styles.body}>
            {isQuote ? (
              <Text style={styles.quote}>{c.body}</Text>
            ) : (
              <Text style={styles.title}>{c.title}</Text>
            )}

            <View style={styles.sourceRow}>
              {c.creator ? (
                <Avatar handle={c.creator} dark size={24} />
              ) : (
                <View style={styles.sourceIcon}>
                  <Ionicons name={TYPE_META[c.type].icon} size={13} color={colors.white} />
                </View>
              )}
              <Text style={styles.source}>
                {isQuote ? c.source : c.meta}
                {isVideo ? ' · Watch on source' : ''}
              </Text>
            </View>

            <View style={styles.helps}>
              <Text style={styles.helpsLabel}>HELPS YOUR GOAL</Text>
              <Text style={styles.helpsText}>
                <Text style={styles.helpsStrong}>{c.goalName ?? g.title}</Text>
                {isQuote ? '. Small facts make the goal feel closer and more yours.' : `. ${c.body}`}
              </Text>
            </View>

            {c.place ? (
              <View style={styles.block}>
                <InfoRow icon="calendar-outline" text={`${c.place.what}, ${c.place.when}`} />
                <InfoRow icon="location-outline" text={[c.place.where, facts.distanceLong].filter(Boolean).join(' · ')} />
                {facts.ratingLong ? <InfoRow icon="star-outline" text={facts.ratingLong} /> : null}
                <InfoRow icon="gift-outline" text={c.place.perk} />
              </View>
            ) : null}

            {c.event ? (
              <View style={styles.block}>
                <InfoRow icon="calendar-outline" text={c.event.when} />
                <InfoRow icon="location-outline" text={c.event.where} />
                <InfoRow icon="sparkles-outline" text={c.event.note} />
                <InfoRow icon="ticket-outline" text={`${c.event.price} (demo)`} />
              </View>
            ) : null}

            {!c.place && !c.event && steps.length ? (
              <View style={styles.block}>
                <Text style={styles.sectionLabel}>THE SHORT VERSION</Text>
                {steps.map((s, i) => (
                  <View key={s} style={styles.step}>
                    <Text style={styles.stepNum}>{i + 1}</Text>
                    <Text style={styles.stepText}>{s}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.actions}>
              <PressableScale
                onPress={() => onSave(c)}
                style={styles.secondary}
                accessibilityLabel={saved ? 'Remove from saved' : 'Save'}
                accessibilityState={{ selected: saved }}
              >
                <Ionicons
                  name={saved ? 'heart' : 'heart-outline'}
                  size={18}
                  color={saved ? CORAL : colors.ink}
                />
                <Text style={styles.secondaryText}>{saved ? 'Saved' : 'Save'}</Text>
              </PressableScale>
              {onOpenFeed ? (
                <PressableScale
                  onPress={() => onOpenFeed(c)}
                  style={styles.secondary}
                  accessibilityLabel={`Scroll more for ${g.title}`}
                >
                  <Ionicons name="infinite" size={19} color={colors.ink} />
                  <Text style={styles.secondaryText}>Scroll more</Text>
                </PressableScale>
              ) : null}
            </View>

            <View style={styles.stepRow}>
              <Ionicons name="bookmark-outline" size={15} color={colors.muted} />
              <Text style={styles.stepRowText} numberOfLines={2}>
                This week&apos;s step: {c.planTitle}
              </Text>
            </View>
            <Btn
              label={planned ? "In this week's plan" : 'Add to this week'}
              onPress={() => onPlan(c)}
              disabled={planned}
            />
          </View>
        </ScrollView>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 230,
    backgroundColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 0 },
  play: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: {
    position: 'absolute',
    left: 16,
    top: 16,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeTag: {
    position: 'absolute',
    right: 16,
    top: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(20,20,20,0.72)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  typeTagText: {
    color: colors.white,
    fontFamily: fonts.sansBold,
    fontSize: 10.5,
    letterSpacing: 0.8,
  },
  body: { paddingHorizontal: 20, paddingTop: 4 },
  title: {
    fontFamily: fonts.serif,
    fontSize: 28,
    lineHeight: 33,
    color: colors.ink,
    letterSpacing: -0.2,
  },
  quote: {
    fontFamily: fonts.serif,
    fontSize: 23,
    lineHeight: 30,
    color: colors.ink,
  },
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 10 },
  sourceIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  source: { flex: 1, fontFamily: fonts.sans, fontSize: 13.5, color: colors.muted },
  helps: {
    marginTop: 16,
    backgroundColor: colors.softYellow,
    borderWidth: 1,
    borderColor: '#f3e2b3',
    borderRadius: 20,
    padding: 16,
  },
  helpsLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 11.5,
    letterSpacing: 1,
    color: '#8a6410',
  },
  helpsText: {
    marginTop: 5,
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
  },
  helpsStrong: { fontFamily: fonts.sansBold },
  block: { marginTop: 18, gap: 10 },
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 11.5,
    letterSpacing: 1.1,
    color: '#a09a8d',
  },
  step: { flexDirection: 'row', gap: 12 },
  stepNum: { fontFamily: fonts.sansBold, fontSize: 15, color: '#e08a00', width: 12 },
  stepText: { flex: 1, fontFamily: fonts.sans, fontSize: 15, lineHeight: 21, color: colors.ink },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  infoIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoText: { flex: 1, fontFamily: fonts.sans, fontSize: 15, color: colors.ink },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  secondary: {
    flex: 1,
    height: 48,
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryText: { fontFamily: fonts.sansSemi, fontSize: 15, color: colors.ink },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, marginBottom: 10 },
  stepRowText: { flex: 1, fontFamily: fonts.sans, fontSize: 13.5, color: colors.muted },
});
