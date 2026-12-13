import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MasonryBoard } from '@/src/components/board/MasonryBoard';
import { GOALS, getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import { byId } from '@/src/data/taxonomy';
import { VOICE_SAMPLE } from '@/src/services/ai';
import type { AnalyticsEvents } from '@/src/services/analytics/events';
import { track } from '@/src/services/analytics/track';
import { demoPick } from '@/src/services/intent/demo';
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

type Guessed = AnalyticsEvents['goal_added'];

/**
 * The preview of a dropped link. A real preview keeps the meta line over its
 * picture. When all we have is the URL (CORS on web, a login wall, no network)
 * it is a clean card instead: site badge, readable title, domain. Never an
 * empty frame, a broken image or somebody else's picture.
 */
function LinkCard({ card }: { card: Unfurled }) {
  const [broken, setBroken] = useState(false);
  // The sample reel is a fixture: its preview is simulated, with demo art.
  const sample = card.source === 'mock' && card.quality === 'rich';
  const image = sample ? Images.tangofeet : card.thumbnailUrl && !broken ? { uri: card.thumbnailUrl } : null;
  const rich = card.quality === 'rich' && !!image;
  return (
    <View style={styles.embed}>
      {rich ? (
        <Text style={styles.embedMeta} numberOfLines={2}>
          {sample
            ? 'instagram.com · reel · embed preview (simulated)'
            : `${card.siteName ?? card.platform} · ${card.title}`}
        </Text>
      ) : (
        <View style={styles.plain}>
          <View style={styles.badge}>
            <Text style={styles.badgeText} numberOfLines={1}>
              {card.platform}
            </Text>
          </View>
          <Text style={styles.plainTitle} numberOfLines={2}>
            {card.title}
          </Text>
          {card.domain ? (
            <Text style={styles.plainDomain} numberOfLines={1}>
              {card.domain}
            </Text>
          ) : null}
        </View>
      )}
      {image ? (
        <Image source={image} style={styles.embedImg} contentFit="cover" onError={() => setBroken(true)} />
      ) : null}
    </View>
  );
}

export function DropzoneStep() {
  const app = useApp();
  const [tab, setTab] = useState<DropKind>('link');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkState, setLinkState] = useState<'idle' | 'reading' | 'ready'>('idle');
  const [linkGoal, setLinkGoal] = useState<GoalId | null>(null);
  const [linkChips, setLinkChips] = useState<GoalId[]>([]);
  /** Set when we are not sure: the line that says why, shown with every goal to pick from. */
  const [linkAsk, setLinkAsk] = useState<string | null>(null);
  /** A goal the AI named that is not in the taxonomy: shown by name, as a chip of its own. */
  const [linkCustom, setLinkCustom] = useState<string | null>(null);
  const [linkCard, setLinkCard] = useState<Unfurled | null>(null);
  /** How the link was read, for analytics when its goal is added. */
  const [linkRead, setLinkRead] = useState<Pick<Guessed, 'band' | 'guess_source'>>({ band: 'low', guess_source: 'local' });
  const [photoState, setPhotoState] = useState<'idle' | 'reading' | 'ready'>('idle');
  const [photoPick, setPhotoPick] = useState<GoalId[]>(['paris']);
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<'idle' | 'rec' | 'done'>('idle');
  const [voiceGoals, setVoiceGoals] = useState<GoalId[]>([]);
  /** The language the AI answers in. The local guesser reads both, whatever this says. */
  const locale = app.language === 'Spanish' ? 'es' : 'en';

  const readLink = async (url: string) => {
    setLinkUrl(url);
    setLinkState('reading');
    const { unfurl, intent } = getServices();
    // Real title and thumbnail where the source allows it, a clean card from the URL otherwise.
    const card = await unfurl.unfurl(url);
    // Through the registry: Gemini when AI is on, the local guesser when it is off or does not answer.
    const result = await intent.chipsForDrop(
      {
        kind: 'link',
        url: card.url,
        provider: card.provider,
        // A title made from the URL is not a second witness: the guesser reads the URL itself.
        title: card.quality === 'rich' ? card.title : undefined,
        description: card.description,
        author: card.author ?? card.handle,
      },
      { locale },
    );
    const pick = demoPick(result.chips.map((c) => ({ goalId: c.goalId, weight: c.confidence })));
    // The AI may name a goal the taxonomy does not have. When that is its best guess, it is what the link is about.
    const named = result.custom?.[0];
    const custom = named && named.confidence >= (result.chips[0]?.confidence ?? 0) ? named.label : null;
    const sure = result.band !== 'low' && pick.goalIds.length > 0 && !pick.unmapped && !custom;
    // What kind of link it was and how sure the guess is. Never the URL or its title.
    track('link_unfurled', { provider: card.provider, source: card.source, quality: card.quality, band: result.band, guess_source: result.source ?? 'local' });
    setLinkRead({ band: result.band, guess_source: result.source ?? 'local' });
    setLinkCard(card);
    setLinkCustom(custom);
    if (sure) {
      setLinkChips(pick.goalIds);
      setLinkGoal(pick.goalIds[0]);
      setLinkAsk(null);
    } else {
      // Not sure, or a goal this demo has no cards for: say so and let the user pick. Never a default guess.
      const others = GOALS.map((g) => g.id).filter((id) => !pick.goalIds.includes(id));
      setLinkChips([...pick.goalIds, ...others]);
      setLinkGoal(null);
      setLinkAsk(
        custom
          ? `Reads as “${custom}”. No demo cards for that goal yet, so pick the closest.`
          : pick.unmapped
            ? `Reads as “${byId(pick.unmapped)?.name}”. No demo cards for that goal yet, so pick the closest.`
            : (result.note ?? 'The link alone does not say what it is about.'),
      );
    }
    setLinkState('ready');
  };

  /** Adds a goal from a drop and counts it. A goal already on the board is neither added nor counted. */
  const addFromDrop = (goalId: GoalId, source: DropKind, read: Pick<Guessed, 'band' | 'guess_source'>) => {
    if (!app.goalIds.includes(goalId)) track('goal_added', { source, goal_id: goalId, ...read });
    app.addGoal(goalId, source);
  };

  const linkAdded = !!linkGoal && app.goalIds.includes(linkGoal);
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
              <Text style={styles.reading}>Reading the link...</Text>
            ) : null}
            {linkState === 'ready' ? (
              <Enter dy={10}>
                {linkCard ? <LinkCard key={linkCard.url} card={linkCard} /> : null}
                <SectionLabel style={{ marginTop: 20 }}>
                  {linkAsk ? 'What do you want from this?' : 'We think this is'}
                </SectionLabel>
                {linkAsk ? <Text style={[styles.muted, styles.ask]}>{linkAsk}</Text> : null}
                {linkCustom ? (
                  // The board holds the demo goals only, so a goal by name is shown, not added: the user picks the closest below.
                  <View style={styles.custom} accessibilityLabel={`Your goal: ${linkCustom}`}>
                    <SelectChip label={linkCustom} on />
                  </View>
                ) : null}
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
                      label={linkGoal ? `Confirm: ${getGoal(linkGoal).title.toLowerCase()}` : 'Pick a goal'}
                      disabled={!linkGoal}
                      onPress={() => {
                        if (!linkGoal) return;
                        addFromDrop(linkGoal, 'link', linkRead);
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
                            // The sample photo is a fixture: nothing read it.
                            photoPick.forEach((g) => addFromDrop(g, 'photo', { band: 'medium', guess_source: 'mock' }));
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
                  const guess = await app.services.ai.guessFromText(text, locale);
                  // Text lands without a confirm step, so only a guess we stand behind is added.
                  if (guess.confidence === 'low' || !guess.goalIds.length) {
                    app.showToast(guess.goalIds.length || !guess.note ? 'Not sure which goal that is. Say a bit more.' : guess.note);
                    return;
                  }
                  guess.goalIds.forEach((g) => addFromDrop(g, 'text', { band: guess.confidence, guess_source: guess.source ?? 'local' }));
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
                const guess = await app.services.ai.guessFromVoice(locale);
                setVoiceGoals(guess.goalIds);
                setVoice('done');
                guess.goalIds.forEach((g) => addFromDrop(g, 'voice', { band: guess.confidence, guess_source: guess.source ?? 'local' }));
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
                  : `“${VOICE_SAMPLE}”`}
            </Text>
            {voice === 'done' ? (
              <View style={styles.voiceChips}>
                {voiceGoals.map((g) => (
                  <SelectChip key={g} label={getGoal(g).title} on />
                ))}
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
  plain: { paddingHorizontal: 14, paddingVertical: 14, gap: 8, alignItems: 'flex-start' },
  badge: { maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.ink },
  badgeText: { color: colors.white, fontFamily: fonts.sansSemi, fontSize: 12 },
  plainTitle: { fontSize: 16, lineHeight: 22, color: colors.ink, fontFamily: fonts.sansSemi },
  plainDomain: { fontSize: 12.5, color: colors.muted, fontFamily: fonts.sans },
  ask: { marginBottom: 10 },
  custom: { flexDirection: 'row', marginBottom: 10 },
  voiceChips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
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
