import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MasonryBoard } from '@/src/components/board/MasonryBoard';
import { PrimaryButton, TextButton } from '@/src/components/onboarding/ui';
import { paywallHref } from '@/src/components/paywall/open';
import { RESTORE_MESSAGES, useOfferings, useRestorePurchases } from '@/src/components/paywall/usePurchases';
import { FutureYouCapture, GENERATING_COPY } from '@/src/components/selfie/FutureYouViews';
import { useFutureYou } from '@/src/components/selfie/useFutureYou';
import { Toast } from '@/src/components/ui/primitives';
import { GOALS, PHOTO_CREDITS, getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import { formatDay, subscriptionPlan } from '@/src/domain';
import { accountHint, accountLabel, useBackendStatus } from '@/src/services/backend/status';
import { offerFromPackage, paywallOffers } from '@/src/services/purchases/offers';
import { packageForPlan } from '@/src/services/purchases/prices';
import { getServices } from '@/src/services/registry';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { GoalId, Region } from '@/src/types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const NUDGE_TIMES = ['08:00', '13:00', '21:00'];
const LANGUAGES = ['English', 'Spanish'];
const REGIONS: { id: Region; label: string }[] = [
  { id: 'US', label: 'US' },
  { id: 'AR', label: 'Argentina' },
];

function nextIn<T>(list: T[], current: T): T {
  return list[(list.indexOf(current) + 1) % list.length];
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const app = useApp();
  const backend = useBackendStatus();
  const [boardOpen, setBoardOpen] = useState(false);
  const [open, setOpen] = useState<'privacy' | 'about' | null>(null);

  const futureYou = app.futureYouReady && app.futureYouOn;
  const goalIds = app.goalIds;
  const stepsDone = app.planItems.filter((p) => p.done).length;
  const suggestions = GOALS.filter((g) => !goalIds.includes(g.id));

  // The plan is the app's stored copy of the entitlement; every price comes from the store's
  // offerings for the current region. Until those have loaded the card shows the plan without a price.
  const sub = app.subscription;
  const { offerings } = useOfferings(app.region);
  const restorer = useRestorePurchases();
  const plans = paywallOffers(offerings, app.region);
  const planId = subscriptionPlan(sub);
  const ownPackage = planId ? packageForPlan(offerings, planId) : null;
  const offer = ownPackage ? offerFromPackage(ownPackage, { region: app.region, monthly: offerings?.current?.monthly }) : null;
  const annual = plans[0]?.offer;

  const status =
    sub.status === 'trial'
      ? { pill: 'FREE TRIAL', tone: styles.pillWarm, text: styles.pillWarmText }
      : sub.status === 'active'
        ? { pill: 'ACTIVE', tone: styles.pillGreen, text: styles.pillGreenText }
        : { pill: sub.status === 'expired' ? 'ENDED' : 'FREE', tone: styles.pillGhost, text: styles.pillGhostText };

  const planLine = !app.isPro
    ? 'Free board only'
    : offer
      ? `${offer.title} · ${offer.priceLabel}`
      : planId === 'monthly'
        ? 'Monthly'
        : 'Annual';
  const renewal =
    sub.status === 'trial'
      ? `Free trial ends ${formatDay(sub.trialEndsAt)}. Then ${offer ? offer.priceLabel : 'your plan starts'} unless you cancel. We remind you ${app.remDays} days before.`
      : sub.status === 'active'
        ? `Renews ${formatDay(sub.renewsAt)}${offer ? ` at ${offer.priceLabel}` : ''}. Cancel any time.`
        : sub.status === 'expired'
          ? 'Your Plus plan has ended. Your board, drops and suggestions stay free, and Plus is here whenever you want it.'
          : 'Your board, drops and suggestions stay free. Plus unlocks your plan and the endless scroll.';
  /** "Annual $59.99 / year · Monthly $12.99 / month", for someone looking at Plus from the free tier. */
  const priceLine = app.isPro ? '' : plans.map((p) => `${p.offer.title} ${p.offer.priceLabel}`).join(' · ');

  const metaBits = [
    app.city && app.city !== 'Other' ? app.city : null,
    `${goalIds.length} ${goalIds.length === 1 ? 'goal' : 'goals'} for 2027`,
  ].filter(Boolean);

  const restore = async () => {
    const outcome = await restorer.restore();
    if (outcome) app.showToast(RESTORE_MESSAGES[outcome]);
  };

  // Future you: the same flow as the onboarding step, opened from the invitation card.
  const fy = useFutureYou('profile');
  const [selfieOpen, setSelfieOpen] = useState(false);

  const addGoal = (id: GoalId) => {
    app.addGoal(id);
    app.showToast(`${getGoal(id).title} added`);
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 20, paddingBottom: 36 },
        ]}
      >
        <View style={styles.column}>
          {/* Header */}
          <View style={styles.header}>
            <View style={[styles.avatarRing, app.futureYouReady && styles.avatarRingOn]}>
              <View style={styles.avatar}>
                {app.futureYouReady ? (
                  <Image
                    source={Images.selfie}
                    style={styles.avatarImg}
                    contentFit="cover"
                    accessibilityLabel="Your selfie"
                  />
                ) : (
                  <Text style={styles.avatarLetter}>
                    {(app.name || 'You').slice(0, 1).toUpperCase()}
                  </Text>
                )}
              </View>
            </View>
            <View style={styles.headerCopy}>
              <Text accessibilityRole="header" style={styles.name} numberOfLines={1}>
                {app.name || 'You'}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {metaBits.join(' · ')}
              </Text>
              <View style={styles.headerPills}>
                <View style={styles.plusPill}>
                  <Ionicons name="sparkles" size={11} color={colors.white} />
                  <Text style={styles.plusPillText}>
                    {!app.isPro ? 'Free' : sub.status === 'trial' ? 'Plus trial' : 'Plus'}
                  </Text>
                </View>
                {app.futureYouReady ? (
                  <View style={styles.softPill}>
                    <Text style={styles.softPillText}>Future you on board</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {/* Stats */}
          <View style={styles.stats}>
            <Stat value={goalIds.length} label="goals" />
            <Stat value={stepsDone} label={stepsDone === 1 ? 'step done' : 'steps done'} />
            <Stat value={app.saved.length} label="saved" />
          </View>

          {/* Board preview */}
          <View style={styles.sectionRow}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              My 2027 board
            </Text>
            {goalIds.length ? (
              <Pressable
                onPress={() => setBoardOpen((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={boardOpen ? 'Show board preview' : 'See the full board'}
                hitSlop={8}
              >
                <Text style={styles.sectionLink}>{boardOpen ? 'Show less' : 'See all'}</Text>
              </Pressable>
            ) : null}
          </View>

          {!goalIds.length ? (
            <View style={styles.boardEmpty}>
              <Ionicons name="images-outline" size={22} color="#8a857b" />
              <Text style={styles.boardEmptyText}>
                Your board is empty. Add a dream below and it lands here.
              </Text>
            </View>
          ) : boardOpen ? (
            <View style={{ marginTop: -16 }}>
              <MasonryBoard goalIds={goalIds} showFutureYou={futureYou} />
            </View>
          ) : (
            <BoardPreview
              goalIds={goalIds}
              futureYou={futureYou}
              onOpen={() => setBoardOpen(true)}
            />
          )}

          {goalIds.length ? (
            <View style={styles.chips}>
              {goalIds.map((id) => (
                <View key={id} style={styles.goalChip}>
                  <View style={styles.goalDot} />
                  <Text style={styles.goalChipText}>{getGoal(id).title}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* You might love */}
          {suggestions.length ? (
            <>
              <View style={styles.sectionRow}>
                <Text accessibilityRole="header" style={styles.sectionTitleSm}>
                  You might love
                </Text>
                <Text style={styles.sectionMeta}>Tap to add</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.loveScroll}
                contentContainerStyle={styles.loveRow}
              >
                {suggestions.map((g) => (
                  <Pressable
                    key={g.id}
                    onPress={() => addGoal(g.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${g.title} to your board`}
                    style={({ pressed }) => [styles.loveTile, pressed && { opacity: 0.85 }]}
                  >
                    <Image source={g.img} style={styles.loveImg} contentFit="cover" />
                    <View style={styles.lovePlus}>
                      <Ionicons name="add" size={18} color={colors.ink} />
                    </View>
                    <Text style={styles.loveTitle} numberOfLines={2}>
                      {g.title}
                    </Text>
                    <Text style={styles.loveArea} numberOfLines={1}>
                      {g.area}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}

          {/* Subscription */}
          <View style={styles.subCard}>
            <View style={styles.subTop}>
              <Text style={styles.subBrand}>ScrollOnward Plus</Text>
              <View style={[styles.pill, status.tone]}>
                <Text style={[styles.pillText, status.text]}>{status.pill}</Text>
              </View>
            </View>
            <Text style={styles.subPlan}>{planLine}</Text>
            <Text style={styles.subRenewal}>{renewal}</Text>
            {priceLine ? <Text style={styles.subPrices}>{priceLine}</Text> : null}

            {!app.isPro ? (
              <Pressable
                // Opens the paywall over the tabs: closing it comes straight back here, with no win-back.
                onPress={() => router.push(paywallHref('profile', 'profile'))}
                accessibilityRole="button"
                accessibilityLabel={annual ? `See plans. ${annual.cta}` : 'See plans'}
                testID="profile-see-plans"
                style={({ pressed }) => [styles.subCta, pressed && { opacity: 0.88 }]}
              >
                <Text style={styles.subCtaText}>{annual ? annual.cta : 'See plans'}</Text>
              </Pressable>
            ) : null}

            <View style={styles.subRows}>
              {app.isPro ? (
                <>
                  <Pressable
                    onPress={() =>
                      app.showToast('Manage subscription opens the App Store in the real app')
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Manage subscription"
                    style={({ pressed }) => [styles.subRow, pressed && { opacity: 0.7 }]}
                  >
                    <Ionicons name="card-outline" size={18} color={colors.white} />
                    <Text style={styles.subRowText}>Manage subscription</Text>
                    <Ionicons name="chevron-forward" size={16} color="#b5b0a6" />
                  </Pressable>
                  <View style={styles.subDivider} />
                </>
              ) : null}
              <Pressable
                onPress={restore}
                disabled={restorer.status === 'busy'}
                accessibilityRole="button"
                accessibilityLabel="Restore purchases"
                accessibilityState={{ busy: restorer.status === 'busy' }}
                style={({ pressed }) => [styles.subRow, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="refresh" size={18} color={colors.white} />
                <Text style={styles.subRowText}>{restorer.status === 'busy' ? 'Restoring...' : 'Restore purchases'}</Text>
                <Ionicons name="chevron-forward" size={16} color="#b5b0a6" />
              </Pressable>
            </View>
          </View>

          {/* Future you */}
          <Text style={styles.groupLabel}>FUTURE YOU</Text>
          <View style={styles.group} testID="future-you">
            {fy.ready ? (
              <>
                <View style={styles.row}>
                  <RowIcon name="sparkles-outline" />
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowLabel}>Show future me tiles</Text>
                    <Text style={styles.rowHint}>On your board and in your scroll. Stored privately (demo), never used for training.</Text>
                  </View>
                  <InkSwitch
                    value={app.futureYouOn}
                    onValueChange={app.setFutureYouOn}
                    label="Show future me tiles"
                  />
                </View>
                <View style={styles.fyRow}>
                  {fy.results.map((r) => (
                    <Image
                      key={r.goalId}
                      source={r.image}
                      style={styles.fyImg}
                      contentFit="cover"
                      accessibilityLabel={`Future you: ${getGoal(r.goalId).title}`}
                    />
                  ))}
                </View>
                {fy.status === 'generating' ? (
                  <Text accessibilityRole="progressbar" accessibilityLabel={GENERATING_COPY} style={styles.fyNote}>
                    {GENERATING_COPY}
                  </Text>
                ) : null}
                {fy.status === 'failed' && fy.error ? (
                  <Text accessibilityLiveRegion="polite" style={styles.fyNote}>
                    {fy.error.message} The pictures you have are still here.
                  </Text>
                ) : null}
                <Divider />
                <SettingRow
                  icon="refresh-outline"
                  label={fy.status === 'failed' && fy.error?.retryable ? 'Try again' : 'Make new ones'}
                  hint="New pictures from the same photos"
                  onPress={() => void fy.generate()}
                  a11y={fy.status === 'failed' && fy.error?.retryable ? 'Try making new pictures again' : 'Make new future you pictures'}
                />
                <Divider />
                <SettingRow
                  icon="trash-outline"
                  label="Delete my photos and future you"
                  danger
                  onPress={() => {
                    fy.remove();
                    setSelfieOpen(false);
                    app.showToast('Photos and future you deleted');
                  }}
                />
              </>
            ) : selfieOpen ? (
              <View style={styles.fyFlow}>
                <FutureYouCapture fy={fy} />
                <View style={styles.fyActions}>
                  {fy.hint ? <Text style={styles.fyHint}>{fy.hint}</Text> : null}
                  <PrimaryButton
                    size="md"
                    label={fy.status === 'generating' ? GENERATING_COPY : fy.status === 'failed' && fy.error?.retryable ? 'Try again' : 'Create my future me'}
                    disabled={!fy.canGenerate}
                    onPress={() => void fy.generate()}
                  />
                  <TextButton
                    label="Skip for now"
                    onPress={() => {
                      fy.skip();
                      setSelfieOpen(false);
                    }}
                  />
                </View>
              </View>
            ) : (
              <SettingRow
                icon="camera-outline"
                label="Add your selfie"
                hint="Optional. See yourself inside your goals. Photos stay private and you can delete them any time."
                onPress={() => setSelfieOpen(true)}
              />
            )}
          </View>

          {/* Settings */}
          <Text style={styles.groupLabel}>SETTINGS</Text>
          <View style={styles.group}>
            <View style={styles.row}>
              <RowIcon name="notifications-outline" />
              <View style={styles.rowCopy}>
                <Text style={styles.rowLabel}>Notifications</Text>
                <Text style={styles.rowHint}>One daily nudge, never more</Text>
              </View>
              <InkSwitch value={app.notif} onValueChange={app.setNotif} label="Notifications" />
            </View>
            <Divider />
            <SettingRow
              icon="time-outline"
              label="Daily nudge"
              value={app.remTime}
              onPress={() => app.setRemTime(nextIn(NUDGE_TIMES, app.remTime))}
              a11y={`Daily nudge at ${app.remTime}. Tap to change`}
            />
            <Divider />
            <SettingRow
              icon="alarm-outline"
              label="Trial reminder"
              value={`${app.remDays} days before`}
              onPress={() => app.setRemDays(app.remDays === 2 ? 3 : 2)}
              a11y={`Trial reminder ${app.remDays} days before. Tap to change`}
            />
            <Divider />
            <View style={styles.row}>
              <RowIcon name="globe-outline" />
              <View style={styles.rowCopy}>
                <Text style={styles.rowLabel}>Region</Text>
              </View>
              <View style={styles.segment} accessibilityRole="radiogroup">
                {REGIONS.map((r) => {
                  const on = app.region === r.id;
                  return (
                    <Pressable
                      key={r.id}
                      onPress={() => app.setRegion(r.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on, checked: on }}
                      accessibilityLabel={`${r.label} prices`}
                      style={[styles.segmentItem, on && styles.segmentItemOn]}
                    >
                      <Text style={[styles.segmentText, on && styles.segmentTextOn]}>
                        {r.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Divider />
            <SettingRow
              icon="language-outline"
              label="Language"
              value={app.language}
              onPress={() => {
                const next = nextIn(LANGUAGES, app.language);
                app.setLanguage(next);
                app.showToast(`Language set to ${next} (demo copy stays in English)`);
              }}
              a11y={`Language ${app.language}. Tap to change`}
            />
            <Divider />
            <SettingRow
              icon="cloud-outline"
              label="Account"
              hint={accountHint(backend)}
              value={accountLabel(backend)}
              onPress={() => {
                void getServices().backend.sync();
                app.showToast(backend.reason ?? accountHint(backend));
              }}
              a11y={`Account: ${accountLabel(backend)}. Tap to sync now`}
            />
            <Divider />
            <SettingRow
              icon="lock-closed-outline"
              label="Privacy"
              expanded={open === 'privacy'}
              onPress={() => setOpen(open === 'privacy' ? null : 'privacy')}
            />
            {open === 'privacy' ? (
              <Text style={styles.expandText}>
                {backend.account === 'none'
                  ? 'Your board, drops and plan stay on this device in the demo.'
                  : 'Your board, goals and plan are saved on this device and backed up to your own private account. Only you can read them.'}{' '}
                Selfies and
                future-you images are private, never used to train models, and you can
                delete your face data any time. Links you drop are shown with the official
                embed and never copied.
              </Text>
            ) : null}
            <Divider />
            <SettingRow
              icon="information-circle-outline"
              label="About"
              expanded={open === 'about'}
              onPress={() => setOpen(open === 'about' ? null : 'about')}
            />
            {open === 'about' ? (
              <Text style={styles.expandText}>
                ScrollOnward turns your 2027 vision board into an endless scroll that moves
                you toward it. This is a clickable demo with mock data: no account, no real
                purchases.{'\n\n'}
                {PHOTO_CREDITS}
              </Text>
            ) : null}
          </View>

          <Text style={styles.groupLabel}>DEMO</Text>
          <View style={styles.group}>
            <SettingRow
              icon="refresh-circle-outline"
              label="Reset demo"
              hint="Clears local demo state and returns to the splash screen"
              danger
              onPress={() => {
                app.resetDemo();
                router.replace('/');
              }}
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerBrand}>ScrollOnward</Text>
            <Text style={styles.footerText}>
              Version {Constants.expoConfig?.version ?? '1.0.0'} · Demo build with mock data
            </Text>
          </View>
        </View>
      </ScrollView>
      <Toast message={app.toast} />
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

// react-native-web tints the "on" thumb teal unless told otherwise.
const webSwitchProps =
  Platform.OS === 'web' ? ({ activeThumbColor: colors.white } as object) : null;

function InkSwitch({
  value,
  onValueChange,
  label,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      accessibilityLabel={label}
      trackColor={{ false: '#d9d4c9', true: colors.ink }}
      thumbColor={colors.white}
      {...webSwitchProps}
    />
  );
}

function Divider() {
  return <View style={styles.divider} />;
}

function RowIcon({ name, danger }: { name: IconName; danger?: boolean }) {
  return (
    <View style={[styles.rowIcon, danger && styles.rowIconDanger]}>
      <Ionicons name={name} size={17} color={danger ? colors.danger : colors.ink} />
    </View>
  );
}

function SettingRow({
  icon,
  label,
  value,
  hint,
  danger,
  expanded,
  onPress,
  a11y,
}: {
  icon: IconName;
  label: string;
  value?: string;
  hint?: string;
  danger?: boolean;
  expanded?: boolean;
  onPress: () => void;
  a11y?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.65 }]}
    >
      <RowIcon name={icon} danger={danger} />
      <View style={styles.rowCopy}>
        <Text style={[styles.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      <Ionicons
        name={
          expanded === undefined
            ? 'chevron-forward'
            : expanded
              ? 'chevron-up'
              : 'chevron-down'
        }
        size={16}
        color="#a09a8d"
      />
    </Pressable>
  );
}

/** A compact collage of the board: one large tile and up to two small ones. */
function BoardPreview({
  goalIds,
  futureYou,
  onOpen,
}: {
  goalIds: GoalId[];
  futureYou: boolean;
  onOpen: () => void;
}) {
  const tiles = goalIds.slice(0, 3).map((id) => {
    const g = getGoal(id);
    const useFy = futureYou && !!g.fy;
    return { id, title: g.title, source: useFy && g.fy ? g.fy : g.img, useFy };
  });
  const more = goalIds.length - tiles.length;
  const [big, ...rest] = tiles;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`Board preview with ${goalIds.length} ${
        goalIds.length === 1 ? 'goal' : 'goals'
      }. Open the full board`}
      style={styles.preview}
    >
      <View style={styles.previewBig}>
        <Image source={big.source} style={styles.previewImg} contentFit="cover" />
        {big.useFy ? (
          <View style={styles.fyBadge}>
            <Text style={styles.fyBadgeText}>YOU IN 2027</Text>
          </View>
        ) : null}
        <View style={styles.previewChip}>
          <View style={styles.goalDot} />
          <Text style={styles.previewChipText} numberOfLines={1}>
            {big.title}
          </Text>
        </View>
      </View>
      {rest.length ? (
        <View style={styles.previewCol}>
          {rest.map((t, i) => (
            <View key={t.id} style={styles.previewSmall}>
              <Image source={t.source} style={styles.previewImg} contentFit="cover" />
              {more > 0 && i === rest.length - 1 ? (
                <View style={styles.previewMore}>
                  <Text style={styles.previewMoreText}>+{more}</Text>
                </View>
              ) : (
                <View style={styles.previewChip}>
                  <View style={styles.goalDot} />
                  <Text style={styles.previewChipText} numberOfLines={1}>
                    {t.title}
                  </Text>
                </View>
              )}
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 18 },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center' },

  header: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  avatarRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    padding: 3,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRingOn: { borderColor: colors.warm },
  avatar: {
    width: 78,
    height: 78,
    borderRadius: 39,
    overflow: 'hidden',
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: 78, height: 78 },
  avatarLetter: { color: colors.white, fontFamily: fonts.serif, fontSize: 34 },
  headerCopy: { flex: 1, minWidth: 0 },
  name: {
    fontFamily: fonts.serif,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.3,
    color: colors.ink,
  },
  meta: { color: colors.muted, fontSize: 14, lineHeight: 19, fontFamily: fonts.sans },
  headerPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  plusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.ink,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  plusPillText: { fontFamily: fonts.sansSemi, fontSize: 12, lineHeight: 16, color: colors.white },
  softPill: {
    backgroundColor: '#ffe9c2',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  softPillText: { fontFamily: fonts.sansSemi, fontSize: 12, lineHeight: 16, color: '#7a4b00' },

  stats: { flexDirection: 'row', gap: 10, marginTop: 20 },
  stat: {
    flex: 1,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 20,
    paddingVertical: 12,
    alignItems: 'center',
  },
  statValue: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 32, color: colors.ink },
  statLabel: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18, color: colors.muted },

  sectionRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 28,
    marginBottom: 12,
  },
  sectionTitle: { fontFamily: fonts.serif, fontSize: 27, lineHeight: 32, color: colors.ink },
  sectionTitleSm: { fontFamily: fonts.serif, fontSize: 23, lineHeight: 28, color: colors.ink },
  sectionLink: {
    fontFamily: fonts.sansSemi,
    fontSize: 14,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  sectionMeta: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.muted },

  preview: { flexDirection: 'row', gap: 8, height: 216 },
  previewBig: { flex: 1.2, borderRadius: 22, overflow: 'hidden', backgroundColor: '#ece7dc' },
  previewCol: { flex: 1, gap: 8 },
  previewSmall: { flex: 1, borderRadius: 20, overflow: 'hidden', backgroundColor: '#ece7dc' },
  previewImg: { width: '100%', height: '100%' },
  previewChip: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    maxWidth: '88%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  previewChipText: {
    flexShrink: 1,
    fontFamily: fonts.sansSemi,
    fontSize: 12.5,
    lineHeight: 16,
    color: colors.ink,
  },
  previewMore: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(20,20,20,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewMoreText: { fontFamily: fonts.serif, fontSize: 30, color: colors.white },
  fyBadge: {
    position: 'absolute',
    left: 8,
    top: 8,
    backgroundColor: 'rgba(20,20,20,0.66)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  fyBadgeText: {
    color: colors.white,
    fontSize: 10,
    lineHeight: 13,
    fontFamily: fonts.sansBold,
    letterSpacing: 0.6,
  },
  boardEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#d9d4c9',
    borderRadius: 20,
    padding: 18,
  },
  boardEmptyText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  goalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 99,
    paddingHorizontal: 12,
    minHeight: 34,
  },
  goalDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#e08a00' },
  goalChipText: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.ink },

  loveScroll: { marginHorizontal: -18 },
  loveRow: { gap: 10, paddingHorizontal: 18 },
  loveTile: { width: 128 },
  loveImg: { width: 128, height: 150, borderRadius: 18 },
  lovePlus: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loveTitle: {
    fontFamily: fonts.sansSemi,
    fontSize: 13.5,
    lineHeight: 18,
    color: colors.ink,
    marginTop: 8,
  },
  loveArea: { fontFamily: fonts.sans, fontSize: 12.5, lineHeight: 17, color: colors.muted },

  subCard: {
    marginTop: 28,
    backgroundColor: colors.ink,
    borderRadius: 26,
    padding: 18,
    boxShadow: '0px 12px 28px rgba(20,20,20,0.16)',
  },
  subTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  subBrand: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 29, color: colors.white },
  pill: { borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: fonts.sansBold, fontSize: 10.5, lineHeight: 14, letterSpacing: 0.8 },
  pillWarm: { backgroundColor: colors.warm },
  pillWarmText: { color: colors.ink },
  pillGreen: { backgroundColor: '#bfe8cf' },
  pillGreenText: { color: '#0f4a2c' },
  pillGhost: { backgroundColor: 'rgba(255,255,255,0.16)' },
  pillGhostText: { color: colors.white },
  subPlan: {
    fontFamily: fonts.sansSemi,
    fontSize: 16,
    lineHeight: 22,
    color: colors.white,
    marginTop: 10,
  },
  subRenewal: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    color: '#cfcac0',
    marginTop: 4,
  },
  subCta: {
    marginTop: 14,
    height: 50,
    borderRadius: 99,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subCtaText: { fontFamily: fonts.sansSemi, fontSize: 16, color: colors.ink },
  subRows: {
    marginTop: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 18,
    paddingHorizontal: 14,
  },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50 },
  subRowText: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 15, color: colors.white },
  subDivider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.18)' },

  groupLabel: {
    marginTop: 26,
    marginBottom: 8,
    marginLeft: 4,
    fontSize: 12,
    fontFamily: fonts.sansSemi,
    color: colors.muted,
    letterSpacing: 1.1,
  },
  group: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 22,
    paddingHorizontal: 14,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 9 },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#f3efe6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconDanger: { backgroundColor: '#fbeae7' },
  rowCopy: { flex: 1, minWidth: 0 },
  rowLabel: { fontFamily: fonts.sansMedium, fontSize: 15.5, lineHeight: 21, color: colors.ink },
  rowHint: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 1,
  },
  rowValue: { fontFamily: fonts.sans, fontSize: 14.5, color: colors.muted },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 46 },
  expandText: {
    fontFamily: fonts.sans,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#55514a',
    paddingLeft: 46,
    paddingBottom: 14,
    marginTop: -2,
  },
  fyRow: { flexDirection: 'row', gap: 8, paddingBottom: 14 },
  fyImg: { flex: 1, aspectRatio: 0.75, borderRadius: 14 },
  fyNote: {
    fontFamily: fonts.sansMedium,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.ink,
    paddingBottom: 12,
  },
  fyFlow: { paddingBottom: 12 },
  fyActions: { marginTop: 16, gap: 8 },
  fyHint: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
  },
  subPrices: {
    fontFamily: fonts.sansMedium,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.white,
    marginTop: 8,
  },

  segment: {
    flexDirection: 'row',
    backgroundColor: '#efeadf',
    borderRadius: 99,
    padding: 3,
  },
  segmentItem: {
    minHeight: 30,
    paddingHorizontal: 12,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemOn: {
    backgroundColor: colors.white,
    boxShadow: '0px 1px 3px rgba(20,20,20,0.12)',
  },
  segmentText: { fontFamily: fonts.sansMedium, fontSize: 13, color: '#5f5b53' },
  segmentTextOn: { fontFamily: fonts.sansSemi, color: colors.ink },

  footer: { alignItems: 'center', marginTop: 30, gap: 2 },
  footerBrand: { fontFamily: fonts.serifItalic, fontStyle: 'italic', fontSize: 18, color: colors.ink },
  footerText: { fontFamily: fonts.sans, fontSize: 12.5, lineHeight: 18, color: colors.muted },
});
