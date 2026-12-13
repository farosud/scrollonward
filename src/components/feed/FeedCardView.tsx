import { Image } from 'expo-image';
import React, { useState } from 'react';
import {
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { TYPE_LABEL } from '@/src/data/content';
import { getGoal } from '@/src/data/goals';
import { colors, fonts } from '@/src/theme/colors';
import type { FeedCard } from '@/src/types';

const { height: SCREEN_H } = Dimensions.get('window');

type Props = {
  card: FeedCard;
  height?: number;
  saved: boolean;
  planned: boolean;
  didIt: boolean;
  showFutureYou: boolean;
  onSave: () => void;
  onPlan: () => void;
  onDidIt: () => void;
  onLess: () => void;
  onStay?: () => void;
  onMix?: () => void;
  onAddNext?: () => void;
  inBoard?: boolean;
};

function Action({
  label,
  onPress,
  active,
}: {
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={styles.action}>
      <View style={[styles.actionBtn, active && styles.actionBtnOn]}>
        <Text style={styles.actionGlyph}>
          {label === 'Save' ? 'S' : label === 'Plan' ? 'P' : label === 'Did it' ? 'D' : 'L'}
        </Text>
      </View>
      <Text style={styles.actionLabel}>{active && label === 'Save' ? 'Saved' : label}</Text>
    </Pressable>
  );
}

export function FeedCardView({
  card,
  height = SCREEN_H,
  saved,
  planned,
  didIt,
  showFutureYou,
  onSave,
  onPlan,
  onDidIt,
  onLess,
  onStay,
  onMix,
  onAddNext,
  inBoard = true,
}: Props) {
  const g = getGoal(card.goal);
  const textOnly = card.type === 'tidbit' || card.type === 'nudge' || card.type === 'recap';
  const img =
    card.type === 'future' && !showFutureYou ? g.img : card.img;
  const [tipIdx, setTipIdx] = useState(0);
  const bg = textOnly
    ? colors.textBg[card.type as keyof typeof colors.textBg] ?? colors.black
    : colors.black;

  return (
    <View style={[styles.card, { height, backgroundColor: bg }]}>
      {!textOnly ? (
        <Image source={img} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
      {!textOnly ? <View style={styles.gradient} /> : null}

      {card.type === 'lesson' || card.type === 'creator' ? (
        <View style={styles.play}>
          <Text style={styles.playIcon}>▶</Text>
        </View>
      ) : null}

      {card.type === 'future' ? (
        <View style={styles.fyTag}>
          <Text style={styles.fyTagText}>YOU IN 2027</Text>
        </View>
      ) : null}

      <View style={styles.copy}>
        <View style={styles.helps}>
          <View style={styles.helpsDot} />
          <Text style={styles.helpsText}>Helps: {g.title}</Text>
        </View>

        {textOnly ? (
          <Text style={styles.typeLabel}>{TYPE_LABEL[card.type].toUpperCase()}</Text>
        ) : null}

        <Text style={[styles.title, textOnly && styles.titleBig]}>{card.title}</Text>
        <Text style={[styles.body, textOnly && styles.bodyBig]}>{card.body}</Text>

        {card.type === 'tip' && card.tips ? (
          <Pressable
            onPress={() => setTipIdx((n) => (n + 1) % 3)}
            style={styles.tipBox}
          >
            <Text style={styles.tipMeta}>
              TIP {tipIdx + 1} OF 3 · TAP FOR NEXT
            </Text>
            <Text style={styles.tipText}>{card.tips[tipIdx]}</Text>
          </Pressable>
        ) : null}

        {card.type === 'school' || card.type === 'event' || card.type === 'nudge' ? (
          <Pressable onPress={onPlan} style={styles.inlineCta}>
            <Text style={styles.inlineCtaText}>
              {planned
                ? 'In your plan'
                : card.type === 'event'
                  ? 'Save to my plan'
                  : card.type === 'school'
                    ? 'Book trial class'
                    : 'Add to this week'}
            </Text>
          </Pressable>
        ) : null}

        {card.type === 'adjacent' ? (
          <View style={styles.adjacentRow}>
            <Pressable onPress={onStay} style={styles.inlineCta}>
              <Text style={styles.inlineCtaText}>
                Stay on {g.title.split(' ').slice(-1)[0]}
              </Text>
            </Pressable>
            <Pressable onPress={onMix} style={[styles.inlineCta, styles.ghostCta]}>
              <Text style={[styles.inlineCtaText, { color: colors.white }]}>
                Mix my goals
              </Text>
            </Pressable>
            {!inBoard && card.next ? (
              <Pressable
                onPress={onAddNext}
                style={[styles.inlineCta, { backgroundColor: colors.warm }]}
              >
                <Text style={styles.inlineCtaText}>+ Add to board</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <Text style={styles.meta}>{card.meta} · keep scrolling</Text>
      </View>

      <View style={styles.actions}>
        <Action label="Save" onPress={onSave} active={saved} />
        <Action label="Plan" onPress={onPlan} active={planned} />
        <Action label="Did it" onPress={onDidIt} active={didIt} />
        <Action label="Less" onPress={onLess} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  gradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  play: {
    position: 'absolute',
    left: '50%',
    top: '38%',
    marginLeft: -36,
    marginTop: -36,
    width: 72,
    height: 72,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIcon: { color: colors.white, fontSize: 28, marginLeft: 4 },
  fyTag: {
    position: 'absolute',
    left: 16,
    top: 62,
    backgroundColor: 'rgba(20,20,20,0.6)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  fyTagText: {
    color: colors.white,
    fontSize: 11,
    fontFamily: fonts.sansBold,
    letterSpacing: 0.8,
  },
  copy: {
    position: 'absolute',
    left: 16,
    right: 80,
    bottom: 28,
  },
  helps: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  helpsDot: {
    width: 7,
    height: 7,
    borderRadius: 99,
    backgroundColor: colors.warm,
  },
  helpsText: {
    color: colors.white,
    fontSize: 12.5,
    fontFamily: fonts.sansSemi,
  },
  typeLabel: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    fontFamily: fonts.sansBold,
    letterSpacing: 1,
    marginTop: 18,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 27,
    lineHeight: 30,
    color: colors.white,
    marginTop: 10,
  },
  titleBig: { fontSize: 30, lineHeight: 34 },
  body: {
    fontFamily: fonts.sans,
    fontSize: 14.5,
    color: 'rgba(255,255,255,0.88)',
    marginTop: 8,
    lineHeight: 20,
  },
  bodyBig: {
    fontFamily: fonts.serif,
    fontSize: 18,
    lineHeight: 24,
  },
  tipBox: {
    marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 16,
    padding: 14,
  },
  tipMeta: {
    fontSize: 11,
    fontFamily: fonts.sansBold,
    color: colors.muted,
  },
  tipText: {
    fontFamily: fonts.serif,
    fontSize: 19,
    color: colors.ink,
    marginTop: 4,
  },
  inlineCta: {
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ghostCta: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  inlineCtaText: {
    fontFamily: fonts.sansSemi,
    fontSize: 14,
    color: colors.ink,
  },
  adjacentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  meta: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12.5,
    marginTop: 12,
    fontFamily: fonts.sans,
  },
  actions: {
    position: 'absolute',
    right: 12,
    bottom: 36,
    gap: 14,
  },
  action: { alignItems: 'center', gap: 4 },
  actionBtn: {
    width: 48,
    height: 48,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnOn: {
    backgroundColor: 'rgba(255,179,71,0.45)',
  },
  actionGlyph: { color: colors.white, fontSize: 18 },
  actionLabel: {
    color: colors.white,
    fontSize: 11,
    fontFamily: fonts.sansSemi,
  },
});
