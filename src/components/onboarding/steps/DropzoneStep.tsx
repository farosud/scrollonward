import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MasonryBoard } from '@/src/components/board/MasonryBoard';
import { demoGoalsFor, getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import { getServices } from '@/src/services/registry';
import type { Unfurled } from '@/src/services/unfurl/parse';
import { SAMPLE_LINK } from '@/src/services/unfurl/service';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { DropKind, GoalId } from '@/src/types';

import {
  BlockHeading,
  Card,
  ChipWrap,
  Em,
  Enter,
  InputField,
  Lede,
  OutlineButton,
  PrimaryButton,
  SectionLabel,
  SelectChip,
  Title,
  ob,
} from '../ui';

const TABS: DropKind[] = ['link', 'photo', 'text', 'voice'];

export function DropzoneStep() {
  const app = useApp();
  const [tab, setTab] = useState<DropKind>('link');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkState, setLinkState] = useState<'idle' | 'reading' | 'ready'>('idle');
  const [linkGoal, setLinkGoal] = useState<GoalId>('tango');
  const [linkChips, setLinkChips] = useState<GoalId[]>(['tango', 'bando']);
  const [linkCard, setLinkCard] = useState<Unfurled | null>(null);
  const [photoState, setPhotoState] = useState<'idle' | 'reading' | 'ready'>('idle');
  const [photoPick, setPhotoPick] = useState<GoalId[]>(['paris']);
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<'idle' | 'rec' | 'done'>('idle');

  const readLink = async (url: string) => {
    setLinkUrl(url);
    setLinkState('reading');
    const { unfurl, intent, analytics } = getServices();
    // Real title and thumbnail where the source allows it, the mock card otherwise.
    const card = await unfurl.unfurl(url);
    const result = await intent.chipsForDrop({
      kind: 'link',
      url: card.url,
      provider: card.provider,
      title: card.title,
      author: card.author,
    });
    let chips = demoGoalsFor(result.chips.map((c) => c.goalId));
    // Nothing in the title maps to a goal with content yet: offer the demo guess.
    if (!chips.length) chips = (await app.services.ai.guessFromLink(url)).goalIds;
    analytics.track('link_unfurled', { provider: card.provider, source: card.source, band: result.band });
    setLinkCard(card);
    setLinkChips(chips);
    setLinkGoal(chips[0]);
    setLinkState('ready');
  };

  const linkAdded = app.goalIds.includes(linkGoal);
  const photoAdded = photoPick.length > 0 && photoPick.every((g) => app.goalIds.includes(g));
  const count = app.goalIds.length;

  return (
    <View>
      <Title>
        Drop anything that looks like <Em>your 2027</Em>
      </Title>
      <Lede>Links, photos, text or voice. Each lands on your board with a goal chip.</Lede>

      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabOn]}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>
              {t[0].toUpperCase() + t.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      <Enter key={tab} dy={8} duration={260}>
        {tab === 'link' ? (
          <View>
            <View style={styles.linkRow}>
              <InputField
                value={linkUrl}
                onChangeText={setLinkUrl}
                placeholder="Paste a link"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
                onSubmitEditing={() => (linkUrl.trim() ? readLink(linkUrl.trim()) : undefined)}
                style={styles.linkInput}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => readLink(SAMPLE_LINK)}
                style={({ pressed }) => [styles.sampleBtn, pressed && { opacity: 0.8 }]}
              >
                <Text style={styles.sampleBtnText}>Paste sample</Text>
              </Pressable>
            </View>
            {linkState === 'reading' ? (
              <Text style={styles.reading}>Reading the reel...</Text>
            ) : null}
            {linkState === 'ready' ? (
              <Enter dy={10}>
                <View style={styles.embed}>
                  <Text style={styles.embedMeta} numberOfLines={2}>
                    {linkCard && linkCard.source !== 'mock'
                      ? `${linkCard.siteName ?? linkCard.provider} · ${linkCard.title}`
                      : 'instagram.com · reel · embed preview (simulated)'}
                  </Text>
                  <Image
                    source={linkCard?.thumbnailUrl ? { uri: linkCard.thumbnailUrl } : Images.tangofeet}
                    style={styles.embedImg}
                    contentFit="cover"
                  />
                </View>
                <SectionLabel style={{ marginTop: 20 }}>We think this is</SectionLabel>
                <ChipWrap>
                  {linkChips.map((g) => (
                    <SelectChip
                      key={g}
                      label={getGoal(g).title}
                      on={linkGoal === g}
                      onPress={() => setLinkGoal(g)}
                    />
                  ))}
                </ChipWrap>
                <View style={{ marginTop: 14 }}>
                  {linkAdded ? (
                    <OutlineButton done label="Added to your board" onPress={() => undefined} />
                  ) : (
                    <PrimaryButton
                      size="md"
                      label={`Confirm: ${getGoal(linkGoal).title.toLowerCase()}`}
                      onPress={() => {
                        app.addGoal(linkGoal, 'link');
                        app.showToast(`${getGoal(linkGoal).title} added to your board`);
                      }}
                    />
                  )}
                </View>
              </Enter>
            ) : null}
          </View>
        ) : null}

        {tab === 'photo' ? (
          <View style={{ marginTop: 14 }}>
            {photoState === 'idle' ? (
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  setPhotoState('reading');
                  const guess = await app.services.ai.guessFromPhoto();
                  setPhotoPick(guess.goalIds);
                  setPhotoState('ready');
                }}
                style={({ pressed }) => [styles.dashed, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.dashedTitle}>Choose sample photo</Text>
                <Text style={styles.muted}>Simulated photo picker</Text>
              </Pressable>
            ) : (
              <View>
                <Image source={Images.eiffel} style={styles.photo} contentFit="cover" />
                {photoState === 'reading' ? (
                  <Text style={styles.reading}>Reading your photo...</Text>
                ) : (
                  <Enter dy={10}>
                    <SectionLabel style={{ marginTop: 20 }}>Looks like</SectionLabel>
                    <ChipWrap>
                      {(['paris', 'french'] as GoalId[]).map((g) => (
                        <SelectChip
                          key={g}
                          multi
                          label={getGoal(g).title}
                          on={photoPick.includes(g)}
                          onPress={() =>
                            setPhotoPick((p) =>
                              p.includes(g) ? p.filter((x) => x !== g) : [...p, g],
                            )
                          }
                        />
                      ))}
                    </ChipWrap>
                    <View style={{ marginTop: 14 }}>
                      {photoAdded ? (
                        <OutlineButton done label="Added to your board" onPress={() => undefined} />
                      ) : (
                        <PrimaryButton
                          size="md"
                          label="Add to my board"
                          disabled={photoPick.length === 0}
                          onPress={() => {
                            photoPick.forEach((g) => app.addGoal(g, 'photo'));
                            app.showToast('Added to your board');
                          }}
                        />
                      )}
                    </View>
                  </Enter>
                )}
              </View>
            )}
          </View>
        ) : null}

        {tab === 'text' ? (
          <Card style={{ marginTop: 14, padding: 10 }}>
            <InputField
              value={text}
              onChangeText={setText}
              placeholder="I want to..."
              multiline
              style={styles.textArea}
            />
            <View style={styles.textActions}>
              <SelectChip
                label="Use sample text"
                onPress={() => setText('I want to feel strong and run 10k without stopping')}
              />
              <SelectChip
                label="Add"
                on={!!text.trim()}
                onPress={async () => {
                  if (!text.trim()) return;
                  const guess = await app.services.ai.guessFromText(text);
                  guess.goalIds.forEach((g) => app.addGoal(g, 'text'));
                  app.showToast('Added to your board');
                }}
              />
            </View>
          </Card>
        ) : null}

        {tab === 'voice' ? (
          <Card style={{ marginTop: 14, alignItems: 'center', paddingVertical: 24 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Record voice"
              onPress={async () => {
                if (voice !== 'idle') return;
                setVoice('rec');
                const guess = await app.services.ai.guessFromVoice();
                setVoice('done');
                guess.goalIds.forEach((g) => app.addGoal(g, 'voice'));
              }}
              style={[styles.mic, voice === 'rec' && { backgroundColor: '#e8463a' }]}
            >
              <Text style={styles.micText}>MIC</Text>
            </Pressable>
            <Text style={[styles.muted, { marginTop: 14, textAlign: 'center' }]}>
              {voice === 'idle'
                ? 'Tap to record (simulated)'
                : voice === 'rec'
                  ? 'Listening... 0:02'
                  : '“Something calm in the mornings, maybe meditation”'}
            </Text>
            {voice === 'done' ? (
              <View style={{ marginTop: 12 }}>
                <SelectChip label="Meditate every morning" on />
              </View>
            ) : null}
          </Card>
        ) : null}
      </Enter>

      <BlockHeading note={count ? `${count} ${count === 1 ? 'dream' : 'dreams'}` : undefined}>
        Your board
      </BlockHeading>
      <MasonryBoard goalIds={app.goalIds} showFutureYou={app.futureYouReady && app.futureYouOn} />
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    marginTop: 22,
    padding: 4,
    borderRadius: 999,
    backgroundColor: ob.track,
  },
  tab: { flex: 1, height: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.ink },
  tabText: { fontSize: 14, fontFamily: fonts.sansMedium, color: colors.muted },
  tabTextOn: { color: colors.white, fontFamily: fonts.sansSemi },
  linkRow: { flexDirection: 'row', gap: 8, marginTop: 14, alignItems: 'center' },
  linkInput: { flex: 1, width: undefined, minHeight: 50, height: 50, borderRadius: 999, fontSize: 15 },
  sampleBtn: {
    height: 50,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sampleBtnText: { color: colors.white, fontFamily: fonts.sansSemi, fontSize: 14 },
  reading: { marginTop: 22, textAlign: 'center', color: colors.muted, fontFamily: fonts.sans, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 13.5, lineHeight: 19, fontFamily: fonts.sans },
  embed: {
    marginTop: 14,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  embedMeta: { fontSize: 12.5, color: colors.muted, paddingHorizontal: 14, paddingVertical: 10, fontFamily: fonts.sans },
  embedImg: { height: 190, width: '100%' },
  dashed: {
    height: 180,
    borderRadius: 20,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: ob.dashed,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dashedTitle: { fontFamily: fonts.sansSemi, fontSize: 15, color: colors.ink },
  photo: { height: 200, borderRadius: 20, width: '100%' },
  textArea: { minHeight: 84, height: 84, borderWidth: 0, paddingTop: 10, textAlignVertical: 'top' },
  textActions: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginTop: 6 },
  mic: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micText: { color: colors.white, fontFamily: fonts.sansBold, fontSize: 13, letterSpacing: 1 },
});
