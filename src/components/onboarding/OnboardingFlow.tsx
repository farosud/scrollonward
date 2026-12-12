import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MasonryBoard } from '@/src/components/board/MasonryBoard';
import { YouMightLove } from '@/src/components/board/YouMightLove';
import { Timeline } from '@/src/components/paywall/Timeline';
import {
  Btn,
  Chip,
  Em,
  Field,
  H1,
  Label,
  SoftSwitch,
  Sub,
  Toast,
} from '@/src/components/ui/primitives';
import { LIFE_AREAS, TANGO_MILESTONES, getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import {
  AGE_RANGES,
  AVOID_OPTIONS,
  CITIES,
  FEEL_OPTIONS,
  MORE_OPTIONS,
  ONBOARDING_STEPS,
  TASTE_OPTIONS,
  WHY_OPTIONS,
  WIN_OPTIONS,
} from '@/src/data/onboarding';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId, ScrollFeel } from '@/src/types';

export function OnboardingFlow() {
  const insets = useSafeAreaInsets();
  const app = useApp();
  const step = app.onboardingStep;
  const stepIndex = ONBOARDING_STEPS.indexOf(step);
  const [build, setBuild] = useState(0);
  const [swapI, setSwapI] = useState(0);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkState, setLinkState] = useState<'idle' | 'reading' | 'ready'>('idle');
  const [linkGoal, setLinkGoal] = useState<GoalId>('tango');
  const [photoState, setPhotoState] = useState<'idle' | 'reading' | 'ready'>('idle');
  const [photoPick, setPhotoPick] = useState<GoalId[]>(['paris']);
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<'idle' | 'rec' | 'done'>('idle');
  const [dropTab, setDropTab] = useState<'link' | 'photo' | 'text' | 'voice'>('link');
  const [fyBusy, setFyBusy] = useState(false);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setSwapI((i) => i + 1), 1300);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (step !== 'building') return undefined;
    let value = 0;
    const t = setInterval(() => {
      value = Math.min(100, value + 4);
      setBuild(value);
    }, 90);
    return () => clearInterval(t);
  }, [step]);

  const cta = useMemo(() => {
    if (step === 'welcome') return 'Build my 2027 board';
    if (step === 'trial') return 'See plans';
    return 'Continue';
  }, [step]);

  let ctaOk = true;
  let skip: (() => void) | null = null;

  if (step === 'areas') ctaOk = app.areas.length >= 3 && app.areas.length <= 6;
  if (step === 'dropzone') ctaOk = app.goalIds.length >= 1;
  if (step === 'selfie') {
    skip = () => app.nextOnboarding();
    ctaOk = app.futureYouReady;
  }
  if (step === 'building') ctaOk = build >= 100;
  if (step === 'dropzone' || step === 'love') {
    // love can always continue; dropzone allows skip once something is there or not
  }

  const body = (() => {
    switch (step) {
      case 'welcome':
        return (
          <View style={{ paddingTop: 30 }}>
            <Text style={styles.eyebrow}>DID YOU KNOW</Text>
            <View style={{ height: 14 }} />
            <H1 size={36}>
              You will scroll about <Em>2+ hours</Em> today.
            </H1>
            <Sub>
              What if every one of those swipes moved you toward the life on your vision board?
            </Sub>
            <View style={styles.welcomeGrid}>
              <Image source={Images.tangofeet} style={styles.welcomeBig} contentFit="cover" />
              <View style={styles.welcomeCol}>
                <Image source={Images.eiffel} style={styles.welcomeSmall} contentFit="cover" />
                <Image source={Images.trail} style={styles.welcomeSmall} contentFit="cover" />
              </View>
            </View>
            <Text style={styles.disclaimer}>
              The 2+ hours stat still needs a source before launch.
            </Text>
          </View>
        );
      case 'swap': {
        const demo = [Images.tangofeet, Images.cafe, Images.studio, Images.zen, Images.milonga];
        const labels = [
          'Helps: Dance tango',
          'Helps: Learn French',
          'Helps: Take your first class',
          'Helps: Meditate every morning',
          'Helps: Dance a tanda',
        ];
        const k = swapI % demo.length;
        return (
          <View style={{ paddingTop: 10, alignItems: 'center' }}>
            <H1>
              Get addicted to <Em>your own year</Em> instead
            </H1>
            <Sub>Same endless scroll. Every card is picked for your goals.</Sub>
            <View style={styles.phone}>
              <Image source={demo[k]} style={styles.phoneImg} contentFit="cover" />
              <View style={styles.phoneLabel}>
                <Text style={styles.phoneLabelText}>{labels[k]}</Text>
              </View>
            </View>
          </View>
        );
      }
      case 'about':
        return (
          <View style={{ paddingTop: 10 }}>
            <H1>First, about you</H1>
            <Sub>So the tone, timing and local cards fit.</Sub>
            <Label>FIRST NAME</Label>
            <Field value={app.name} onChangeText={app.setName} />
            <Label>AGE RANGE</Label>
            <View style={styles.wrap}>
              {AGE_RANGES.map((a) => (
                <Chip
                  key={a}
                  label={a}
                  on={app.ageRange === a}
                  onPress={() => app.setAgeRange(a)}
                />
              ))}
            </View>
            <Label>LANGUAGE</Label>
            <View style={styles.wrap}>
              {['English', 'Spanish'].map((a) => (
                <Chip
                  key={a}
                  label={a}
                  on={app.language === a}
                  onPress={() => app.setLanguage(a)}
                />
              ))}
            </View>
            <Label>CITY (TYPED, NOT GPS)</Label>
            <View style={styles.wrap}>
              {CITIES.map((a) => (
                <Chip key={a} label={a} on={app.city === a} onPress={() => app.setCity(a)} />
              ))}
            </View>
          </View>
        );
      case 'areas':
        return (
          <View style={{ paddingTop: 10 }}>
            <H1>
              Which parts of life matter most in <Em>2027</Em>?
            </H1>
            <Sub>Pick 3 to 6.</Sub>
            <View style={[styles.wrap, { marginTop: 24, justifyContent: 'center' }]}>
              {LIFE_AREAS.map((a) => (
                <Chip
                  key={a}
                  label={a}
                  on={app.areas.includes(a)}
                  onPress={() => app.toggleArea(a)}
                />
              ))}
            </View>
          </View>
        );
      case 'dropzone':
        skip = () => app.nextOnboarding();
        return (
          <View style={{ paddingTop: 6 }}>
            <H1>
              Drop anything that looks like <Em>your 2027</Em>
            </H1>
            <Sub>Links, photos, text or voice. Each lands on your board with a goal chip.</Sub>
            <View style={styles.dropTabs}>
              {(['link', 'photo', 'text', 'voice'] as const).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => setDropTab(t)}
                  style={[styles.dropTab, dropTab === t && styles.dropTabOn]}
                >
                  <Text style={[styles.dropTabText, dropTab === t && styles.dropTabTextOn]}>
                    {t[0].toUpperCase() + t.slice(1)}
                  </Text>
                </Pressable>
              ))}
            </View>

            {dropTab === 'link' ? (
              <View>
                <View style={styles.linkRow}>
                  <Field
                    value={linkUrl}
                    onChangeText={setLinkUrl}
                    placeholder="Paste a link"
                    style={{ flex: 1, marginTop: 0, height: 48, borderRadius: 999 }}
                  />
                  <Pressable
                    onPress={async () => {
                      setLinkUrl('https://www.instagram.com/reel/C9tAnGo2027/');
                      setLinkState('reading');
                      const guess = await app.services.ai.guessFromLink(
                        'https://www.instagram.com/reel/C9tAnGo2027/',
                      );
                      setLinkGoal(guess.goalIds[0]);
                      setLinkState('ready');
                    }}
                    style={styles.sampleBtn}
                  >
                    <Text style={styles.sampleBtnText}>Paste sample</Text>
                  </Pressable>
                </View>
                {linkState === 'reading' ? (
                  <Text style={styles.mutedCenter}>Reading the reel...</Text>
                ) : null}
                {linkState === 'ready' ? (
                  <View style={{ marginTop: 14 }}>
                    <View style={styles.embed}>
                      <Text style={styles.embedMeta}>
                        instagram.com · reel · embed preview (simulated)
                      </Text>
                      <Image
                        source={Images.tangofeet}
                        style={{ height: 180, width: '100%' }}
                        contentFit="cover"
                      />
                    </View>
                    <Label>WE THINK THIS IS</Label>
                    <View style={styles.wrap}>
                      {(['tango', 'bando'] as GoalId[]).map((g) => (
                        <Chip
                          key={g}
                          label={getGoal(g).title}
                          on={linkGoal === g}
                          onPress={() => setLinkGoal(g)}
                        />
                      ))}
                    </View>
                    <View style={{ marginTop: 12 }}>
                      <Btn
                        label={
                          app.goalIds.includes(linkGoal)
                            ? 'Added to your board'
                            : `Confirm: ${getGoal(linkGoal).title.toLowerCase()}`
                        }
                        ghost={app.goalIds.includes(linkGoal)}
                        onPress={() => {
                          app.addGoal(linkGoal, 'link');
                          app.showToast(`${getGoal(linkGoal).title} added to your board`);
                        }}
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}

            {dropTab === 'photo' ? (
              <View style={{ marginTop: 12 }}>
                {photoState === 'idle' ? (
                  <Pressable
                    onPress={async () => {
                      setPhotoState('reading');
                      const guess = await app.services.ai.guessFromPhoto();
                      setPhotoPick(guess.goalIds);
                      setPhotoState('ready');
                    }}
                    style={styles.dashed}
                  >
                    <Text style={styles.dashedTitle}>Choose sample photo</Text>
                    <Text style={styles.muted}>Simulated photo picker</Text>
                  </Pressable>
                ) : (
                  <View>
                    <Image
                      source={Images.eiffel}
                      style={{ height: 200, borderRadius: 18, width: '100%' }}
                      contentFit="cover"
                    />
                    {photoState === 'reading' ? (
                      <Text style={styles.mutedCenter}>Reading your photo...</Text>
                    ) : (
                      <View>
                        <Label>LOOKS LIKE</Label>
                        <View style={styles.wrap}>
                          {(['paris', 'french'] as GoalId[]).map((g) => (
                            <Chip
                              key={g}
                              label={getGoal(g).title}
                              on={photoPick.includes(g)}
                              onPress={() =>
                                setPhotoPick((p) =>
                                  p.includes(g) ? p.filter((x) => x !== g) : [...p, g],
                                )
                              }
                            />
                          ))}
                        </View>
                        <View style={{ marginTop: 12 }}>
                          <Btn
                            label={
                              photoPick.length > 0 &&
                              photoPick.every((g) => app.goalIds.includes(g))
                                ? 'Added to your board'
                                : 'Add to my board'
                            }
                            ghost={
                              photoPick.length > 0 &&
                              photoPick.every((g) => app.goalIds.includes(g))
                            }
                            onPress={() => {
                              photoPick.forEach((g) => app.addGoal(g, 'photo'));
                              app.showToast('Added to your board');
                            }}
                          />
                        </View>
                      </View>
                    )}
                  </View>
                )}
              </View>
            ) : null}

            {dropTab === 'text' ? (
              <View style={{ marginTop: 12 }}>
                <View style={styles.box}>
                  <Field
                    value={text}
                    onChangeText={setText}
                    placeholder="I want to..."
                    multiline
                    style={{ height: 80, marginTop: 0, borderWidth: 0 }}
                  />
                  <View style={styles.wrap}>
                    <Chip
                      label="Use sample text"
                      onPress={() =>
                        setText('I want to feel strong and run 10k without stopping')
                      }
                    />
                    <Chip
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
                </View>
              </View>
            ) : null}

            {dropTab === 'voice' ? (
              <View style={[styles.box, { marginTop: 12, alignItems: 'center' }]}>
                <Pressable
                  onPress={async () => {
                    if (voice !== 'idle') return;
                    setVoice('rec');
                    const guess = await app.services.ai.guessFromVoice();
                    setVoice('done');
                    guess.goalIds.forEach((g) => app.addGoal(g, 'voice'));
                  }}
                  style={[
                    styles.mic,
                    voice === 'rec' && { backgroundColor: '#e8463a' },
                  ]}
                >
                  <Text style={{ color: '#fff', fontFamily: fonts.sansBold }}>MIC</Text>
                </Pressable>
                <Text style={[styles.muted, { marginTop: 10, textAlign: 'center' }]}>
                  {voice === 'idle'
                    ? 'Tap to record (simulated)'
                    : voice === 'rec'
                      ? 'Listening... 0:02'
                      : '“Something calm in the mornings, maybe meditation”'}
                </Text>
                {voice === 'done' ? (
                  <View style={{ marginTop: 10 }}>
                    <Chip label="Meditate every morning" on />
                  </View>
                ) : null}
              </View>
            ) : null}

            <Text style={[styles.serif, { marginTop: 22, fontSize: 22 }]}>Your board</Text>
            <MasonryBoard
              goalIds={app.goalIds}
              showFutureYou={app.futureYouReady && app.futureYouOn}
            />
          </View>
        );
      case 'love':
        return (
          <View style={{ paddingTop: 4 }}>
            <H1>
              Your board is <Em>taking shape</Em>
            </H1>
            <Sub>Tap + on anything else you want in 2027.</Sub>
            <MasonryBoard
              goalIds={app.goalIds}
              showFutureYou={app.futureYouReady && app.futureYouOn}
            />
            <Text style={[styles.serif, { marginTop: 20, fontSize: 22 }]}>You might love</Text>
            <YouMightLove
              board={app.goalIds}
              onAdd={(id) => {
                app.addGoal(id);
                app.showToast(`${getGoal(id).title} added`);
              }}
            />
          </View>
        );
      case 'confirm':
        return (
          <View style={{ paddingTop: 6 }}>
            <Image
              source={Images.tangofeet}
              style={{ height: 150, borderRadius: 18, width: '100%' }}
              contentFit="cover"
            />
            <View style={{ height: 16 }} />
            <H1 size={27}>
              What would make <Em>tango</Em> a win in 2027?
            </H1>
            <View style={{ gap: 8, marginTop: 18 }}>
              {WIN_OPTIONS.map((w) => (
                <Chip key={w} label={w} on={app.win === w} onPress={() => app.setWin(w)} />
              ))}
            </View>
            <View style={[styles.box, { marginTop: 16, flexDirection: 'row', gap: 12 }]}>
              <Text style={{ flex: 1, fontSize: 14, fontFamily: fonts.sans, color: colors.ink }}>
                Show classes and milongas near {app.city}. City level only, never GPS.
              </Text>
              <SoftSwitch value={app.localCards} onValueChange={app.setLocalCards} />
            </View>
          </View>
        );
      case 'why':
        return (
          <View style={{ paddingTop: 10 }}>
            <H1>
              Why does <Em>tango</Em> matter to you?
            </H1>
            <Sub>We show this back to you on the hard days.</Sub>
            <View style={{ gap: 8, marginTop: 22 }}>
              {WHY_OPTIONS.map((w) => (
                <Chip key={w} label={w} on={app.why === w} onPress={() => app.setWhy(w)} />
              ))}
            </View>
            <Field
              value={app.why}
              onChangeText={app.setWhy}
              multiline
              style={{ height: 70, marginTop: 14 }}
            />
          </View>
        );
      case 'breakdown':
        return (
          <View style={{ paddingTop: 6 }}>
            <H1>Your tango plan</H1>
            <Sub>Win: {app.win.toLowerCase()}.</Sub>
            <View style={{ marginTop: 18, gap: 10 }}>
              {TANGO_MILESTONES.map((m) => (
                <View key={m[0]} style={styles.mile}>
                  <Text style={styles.mileDate}>{m[0]}</Text>
                  <Text style={styles.mileText}>{m[1]}</Text>
                </View>
              ))}
            </View>
            <View style={styles.firstStep}>
              <Text style={{ fontFamily: fonts.sans, fontSize: 15, color: colors.ink }}>
                <Text style={{ fontFamily: fonts.sansBold }}>First step this week: </Text>
                book a beginner class, Thursday 20:00 in Godoy Cruz.
              </Text>
            </View>
          </View>
        );
      case 'selfie':
        return (
          <View style={{ paddingTop: 2 }}>
            <H1 size={28}>
              Add your face to <Em>your 2027</Em>
            </H1>
            <Sub>
              Optional. We place you inside your goals, like dancing tango or in Paris.
            </Sub>
            {!app.futureYouReady ? (
              <View>
                <View style={styles.camera}>
                  {app.selfieShots > 0 ? (
                    <Image
                      source={Images.selfie}
                      style={{ height: 200, width: '100%' }}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={styles.faceGuide} />
                  )}
                  {flash ? <View style={styles.flash} /> : null}
                  <Text style={styles.camMeta}>
                    Simulated camera · {app.selfieShots} of 2 to 4 photos
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Pressable
                    style={[styles.outlineBtn, { flex: 1 }]}
                    onPress={() => {
                      setFlash(true);
                      setTimeout(() => setFlash(false), 180);
                      app.setSelfieShots((s) => Math.min(4, s + 1));
                    }}
                  >
                    <Text style={styles.outlineBtnText}>Take a selfie</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.outlineBtn, { flex: 1 }]}
                    onPress={() => app.setSelfieShots(3)}
                  >
                    <Text style={styles.outlineBtnText}>Upload photos</Text>
                  </Pressable>
                </View>
                <Text style={[styles.muted, { marginTop: 10, lineHeight: 18 }]}>
                  Good light, face toward the camera, no sunglasses, only you in the photo. 18+
                  only.
                </Text>
                <Pressable
                  onPress={() => app.setSelfieConsent(!app.selfieConsent)}
                  style={styles.consent}
                >
                  <View
                    style={[
                      styles.check,
                      app.selfieConsent && { backgroundColor: colors.ink },
                    ]}
                  >
                    {app.selfieConsent ? (
                      <Text style={{ color: '#fff', fontSize: 12 }}>✓</Text>
                    ) : null}
                  </View>
                  <Text style={styles.consentText}>
                    I agree that my photos are sent to our image AI partner only to make my 2027
                    pictures. They are never used to train models, and I can delete them any time.
                  </Text>
                </Pressable>
                <View style={{ marginTop: 10 }}>
                  <Btn
                    label={fyBusy ? 'Creating your future you...' : 'Create my future me'}
                    disabled={app.selfieShots < 2 || !app.selfieConsent || fyBusy}
                    onPress={async () => {
                      setFyBusy(true);
                      await app.services.images.generateFutureYou(app.goalIds);
                      app.setFutureYouReady(true);
                      setFyBusy(false);
                    }}
                  />
                </View>
              </View>
            ) : (
              <View style={{ marginTop: 16 }}>
                <View style={styles.fyGrid}>
                  {[Images.fy_tango, Images.fy_paris, Images.fy_run, Images.fy_mountains].map(
                    (src, i) => (
                      <View key={i} style={{ width: '48%', position: 'relative' }}>
                        <Image
                          source={src}
                          style={{ height: 170, borderRadius: 14, width: '100%' }}
                          contentFit="cover"
                        />
                        <View style={styles.fyBadge}>
                          <Text style={styles.fyBadgeText}>YOU IN 2027</Text>
                        </View>
                      </View>
                    ),
                  )}
                </View>
                <Text style={[styles.muted, { textAlign: 'center', marginTop: 10 }]}>
                  Illustrated placeholder faces. Real AI images would be labeled.
                </Text>
              </View>
            )}
          </View>
        );
      case 'prefs':
        return (
          <View style={{ paddingTop: 10 }}>
            <H1>
              How should your scroll <Em>feel</Em>?
            </H1>
            <Sub>It never ends, so make it yours. No daily limit to set.</Sub>
            <View style={{ gap: 8, marginTop: 22 }}>
              {FEEL_OPTIONS.map((w) => (
                <Chip
                  key={w}
                  label={w}
                  on={app.feel === w}
                  onPress={() => app.setFeel(w as ScrollFeel)}
                />
              ))}
            </View>
            <Label>SHOW ME MORE OF</Label>
            <View style={styles.wrap}>
              {MORE_OPTIONS.map((w) => (
                <Chip
                  key={w}
                  label={w}
                  on={app.moreOf.includes(w)}
                  onPress={() => app.toggleMoreOf(w)}
                />
              ))}
            </View>
          </View>
        );
      case 'tastes':
        return (
          <View style={{ paddingTop: 10 }}>
            <H1>
              Which formats help you <Em>most</Em>?
            </H1>
            <View style={[styles.wrap, { marginTop: 24, justifyContent: 'center' }]}>
              {TASTE_OPTIONS.map((w) => (
                <Chip
                  key={w}
                  label={w}
                  on={app.tastes.includes(w)}
                  onPress={() => app.toggleTaste(w)}
                />
              ))}
            </View>
            <Label>THINGS TO AVOID</Label>
            <View style={[styles.wrap, { justifyContent: 'center' }]}>
              {AVOID_OPTIONS.map((w) => (
                <Chip
                  key={w}
                  label={w}
                  on={app.avoid.includes(w)}
                  onPress={() => app.toggleAvoid(w)}
                />
              ))}
            </View>
          </View>
        );
      case 'building': {
        const steps = [
          'Finding beginner tango lessons',
          `Schools near ${app.city}`,
          "This week's milongas",
          'Phrases for your Paris café',
          'Easy runs for your 10k',
        ];
        return (
          <View style={{ paddingTop: 20, alignItems: 'center' }}>
            <H1>Building your plan</H1>
            <View style={styles.ringOuter}>
              <View
                style={[
                  styles.ringProgress,
                  {
                    // approximate fill via border width trick
                    borderColor: colors.ink,
                    opacity: 0.15 + build / 120,
                  },
                ]}
              />
              <View style={styles.ringInner}>
                <Text style={styles.ringText}>{Math.min(100, build)}%</Text>
              </View>
            </View>
            <View style={{ width: '100%', gap: 10, marginTop: 8 }}>
              {steps.map((s, i) => (
                <View key={s} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <Text
                    style={{
                      color: build > i * 20 + 10 ? colors.ink : '#bbb5aa',
                      fontFamily: fonts.sansBold,
                    }}
                  >
                    ✓
                  </Text>
                  <Text
                    style={{
                      fontSize: 15,
                      fontFamily: fonts.sans,
                      color: build > i * 20 + 10 ? colors.ink : '#bbb5aa',
                    }}
                  >
                    {s}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        );
      }
      case 'reminders':
        return (
          <View style={{ paddingTop: 10 }}>
            <H1>
              We&apos;ll remind you, <Em>promise</Em>
            </H1>
            <Sub>One daily nudge, and a heads up before your trial ends.</Sub>
            <Label>DAILY NUDGE</Label>
            <View style={styles.wrap}>
              {['08:00', '13:00', '21:00'].map((t) => (
                <Chip
                  key={t}
                  label={t}
                  on={app.remTime === t}
                  onPress={() => app.setRemTime(t)}
                />
              ))}
            </View>
            <Label>REMIND ME BEFORE THE TRIAL ENDS</Label>
            <View style={styles.wrap}>
              {[2, 3].map((d) => (
                <Chip
                  key={d}
                  label={`${d} days before`}
                  on={app.remDays === d}
                  onPress={() => app.setRemDays(d)}
                />
              ))}
            </View>
            <View
              style={[
                styles.box,
                {
                  marginTop: 20,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                },
              ]}
            >
              <Text style={{ flex: 1, fontSize: 15, fontFamily: fonts.sans }}>
                Allow notifications (simulated)
              </Text>
              <SoftSwitch value={app.notif} onValueChange={app.setNotif} />
            </View>
          </View>
        );
      case 'trial':
        return (
          <View style={{ paddingTop: 10 }}>
            <H1>How your free trial works</H1>
            <Timeline days={app.remDays} />
            <Text
              style={{
                textAlign: 'center',
                fontFamily: fonts.sansSemi,
                marginTop: 10,
                color: colors.ink,
              }}
            >
              No payment due now
            </Text>
          </View>
        );
      default:
        return null;
    }
  })();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={app.backOnboarding} style={styles.back}>
          <Text style={{ fontSize: 18, color: colors.ink }}>‹</Text>
        </Pressable>
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: `${((stepIndex + 1) / ONBOARDING_STEPS.length) * 100}%` },
            ]}
          />
        </View>
        <Text style={styles.stepCount}>
          {stepIndex + 1}/{ONBOARDING_STEPS.length}
        </Text>
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        {body}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Btn label={cta} onPress={app.nextOnboarding} disabled={!ctaOk} />
        {skip ? (
          <Pressable onPress={skip} style={{ marginTop: 10 }}>
            <Text style={styles.skip}>Skip for now</Text>
          </Pressable>
        ) : null}
      </View>
      <Toast message={app.toast} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  back: {
    width: 38,
    height: 38,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    flex: 1,
    height: 5,
    borderRadius: 9,
    backgroundColor: colors.line,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.ink },
  stepCount: {
    width: 44,
    textAlign: 'right',
    fontSize: 12,
    color: colors.muted,
    fontFamily: fonts.sans,
  },
  footer: { paddingHorizontal: 22, paddingTop: 10 },
  skip: {
    textAlign: 'center',
    fontSize: 14,
    color: colors.muted,
    fontFamily: fonts.sans,
  },
  eyebrow: {
    fontSize: 13,
    letterSpacing: 1.5,
    color: colors.muted,
    textAlign: 'center',
    fontFamily: fonts.sansSemi,
  },
  welcomeGrid: { flexDirection: 'row', gap: 10, marginTop: 30 },
  welcomeBig: { flex: 1, height: 200, borderRadius: 18 },
  welcomeCol: { flex: 1, gap: 10 },
  welcomeSmall: { flex: 1, borderRadius: 18 },
  disclaimer: {
    fontSize: 11,
    color: '#a09a8d',
    textAlign: 'center',
    marginTop: 10,
    fontFamily: fonts.sans,
  },
  phone: {
    marginTop: 24,
    width: 190,
    height: 330,
    borderRadius: 30,
    borderWidth: 6,
    borderColor: colors.ink,
    overflow: 'hidden',
    backgroundColor: colors.ink,
  },
  phoneImg: { width: '100%', height: '100%' },
  phoneLabel: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 14,
  },
  phoneLabelText: {
    alignSelf: 'flex-start',
    fontSize: 10.5,
    color: colors.white,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 4,
    overflow: 'hidden',
    fontFamily: fonts.sans,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  dropTabs: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
    marginBottom: 8,
  },
  dropTab: {
    flex: 1,
    height: 36,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropTabOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dropTabText: { fontSize: 13, fontFamily: fonts.sansMedium, color: colors.ink },
  dropTabTextOn: { color: colors.white },
  linkRow: { flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'center' },
  sampleBtn: {
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sampleBtnText: { color: colors.white, fontFamily: fonts.sansMedium, fontSize: 14 },
  mutedCenter: {
    marginTop: 26,
    textAlign: 'center',
    color: colors.muted,
    fontFamily: fonts.sans,
  },
  muted: { color: colors.muted, fontSize: 13, fontFamily: fonts.sans },
  embed: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  embedMeta: {
    fontSize: 12,
    color: colors.muted,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: fonts.sans,
  },
  dashed: {
    height: 200,
    borderRadius: 20,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#d9d4c9',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dashedTitle: { fontFamily: fonts.sansSemi, color: colors.ink },
  box: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 18,
    padding: 14,
  },
  mic: {
    width: 70,
    height: 70,
    borderRadius: 99,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serif: { fontFamily: fonts.serif, color: colors.ink },
  mile: {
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
  mileDate: {
    width: 46,
    fontSize: 12,
    fontFamily: fonts.sansBold,
    color: colors.muted,
  },
  mileText: { flex: 1, fontSize: 15, fontFamily: fonts.sans, color: colors.ink },
  firstStep: {
    marginTop: 14,
    backgroundColor: colors.softYellow,
    borderRadius: 16,
    padding: 14,
  },
  camera: {
    marginTop: 16,
    height: 200,
    borderRadius: 22,
    backgroundColor: '#1b1b1b',
    overflow: 'hidden',
    position: 'relative',
  },
  faceGuide: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: 110,
    height: 140,
    marginLeft: -55,
    marginTop: -70,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.6)',
    borderRadius: 70,
  },
  flash: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.white,
  },
  camMeta: {
    position: 'absolute',
    left: 10,
    top: 10,
    color: colors.white,
    fontSize: 11,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 4,
    overflow: 'hidden',
    fontFamily: fonts.sans,
  },
  outlineBtn: {
    minHeight: 46,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  outlineBtnText: { fontFamily: fonts.sansMedium, color: colors.ink, fontSize: 14 },
  consent: {
    marginTop: 10,
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.softYellow,
    borderRadius: 14,
    padding: 12,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.sans,
    color: colors.ink,
  },
  fyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fyBadge: {
    position: 'absolute',
    left: 8,
    top: 8,
    backgroundColor: 'rgba(20,20,20,0.6)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  fyBadgeText: {
    color: colors.white,
    fontSize: 10,
    fontFamily: fonts.sansBold,
    letterSpacing: 0.6,
  },
  ringOuter: {
    marginVertical: 28,
    width: 150,
    height: 150,
    borderRadius: 999,
    borderWidth: 10,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringProgress: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 999,
    borderWidth: 10,
  },
  ringInner: {
    width: 124,
    height: 124,
    borderRadius: 999,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringText: { fontFamily: fonts.serif, fontSize: 36, color: colors.ink },
});
