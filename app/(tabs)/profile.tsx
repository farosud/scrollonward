import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MasonryBoard } from '@/src/components/board/MasonryBoard';
import { YouMightLove } from '@/src/components/board/YouMightLove';
import { Chip, SoftSwitch } from '@/src/components/ui/primitives';
import { PHOTO_CREDITS, getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const app = useApp();

  const planLabel =
    app.subscription.kind === 'none'
      ? 'Free board only'
      : app.subscription.plan === 'annual'
        ? app.region === 'AR'
          ? 'Annual $29.99'
          : 'Annual $59.99'
        : app.subscription.plan === 'winback'
          ? app.region === 'AR'
            ? 'Win-back $19.99'
            : 'Win-back $39.99'
          : app.region === 'AR'
            ? 'Monthly $5.99'
            : 'Monthly $12.99';

  const statusLabel =
    app.subscription.kind === 'none'
      ? 'Not subscribed'
      : app.subscription.kind === 'trial'
        ? `Free trial, ends ${app.subscription.endsAt}`
        : `Active, renews ${app.subscription.renewsAt}`;

  return (
    <ScrollView
      style={[styles.screen, { paddingTop: insets.top + 8 }]}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
    >
      <View style={styles.header}>
        <View style={styles.avatar}>
          {app.futureYouReady ? (
            <Image
              source={Images.selfie}
              style={{ width: 64, height: 64 }}
              contentFit="cover"
            />
          ) : (
            <Text style={styles.avatarLetter}>{(app.name || 'E').slice(0, 1)}</Text>
          )}
        </View>
        <View>
          <Text style={styles.name}>{app.name || 'You'}</Text>
          <Text style={styles.meta}>
            {app.city} · {app.goalIds.length} goals on your board
          </Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>My 2027 board</Text>
      <MasonryBoard
        goalIds={app.goalIds}
        showFutureYou={app.futureYouReady && app.futureYouOn}
      />
      <Text style={[styles.sectionTitle, { fontSize: 22, marginTop: 22 }]}>
        You might love
      </Text>
      <YouMightLove
        board={app.goalIds}
        onAdd={(id) => {
          app.addGoal(id);
          app.showToast(`${getGoal(id).title} added`);
        }}
      />

      <Group title="Subscription">
        <Row label="Plan" value={`ScrollOnward Plus, ${planLabel}`} />
        <Row label="Status" value={statusLabel} />
        <Row label="Region" value={app.region === 'AR' ? 'Argentina' : 'United States'} />
        <Row label="Trial reminder" value={`${app.remDays} days before`} />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <Chip
            label="US prices"
            on={app.region === 'US'}
            onPress={() => app.setRegion('US')}
          />
          <Chip
            label="Argentina prices"
            on={app.region === 'AR'}
            onPress={() => app.setRegion('AR')}
          />
          <Chip
            label="Restore purchases"
            onPress={async () => {
              await app.services.subscriptions.restore();
              app.showToast('Restore purchases (simulated): you are up to date');
            }}
          />
        </View>
      </Group>

      <Group title="Future you">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ flex: 1, fontSize: 15, fontFamily: fonts.sans }}>
            Show future me tiles
          </Text>
          <SoftSwitch value={app.futureYouOn} onValueChange={app.setFutureYouOn} />
        </View>
        <Text style={styles.note}>
          {app.futureYouReady
            ? 'Selfies and generated images stored privately (demo). Never used for training.'
            : 'No face data stored.'}
        </Text>
        {app.futureYouReady ? (
          <View style={styles.fyRow}>
            {[Images.fy_tango, Images.fy_paris, Images.fy_run, Images.fy_mountains].map(
              (src, i) => (
                <Image
                  key={i}
                  source={src}
                  style={{ width: 70, height: 90, borderRadius: 10 }}
                  contentFit="cover"
                />
              ),
            )}
          </View>
        ) : null}
        <View style={{ marginTop: 10 }}>
          {app.futureYouReady ? (
            <Chip
              label="Delete my face data"
              onPress={() => {
                app.setFutureYouReady(false);
                app.setSelfieShots(0);
                app.setSelfieConsent(false);
                app.showToast('Face data deleted');
              }}
            />
          ) : (
            <Chip
              label="Add my face (simulated)"
              onPress={() => {
                app.setSelfieShots(3);
                app.setSelfieConsent(true);
                app.setFutureYouReady(true);
                app.showToast('Future you created (simulated)');
              }}
            />
          )}
        </View>
      </Group>

      <Group title="Demo">
        <Pressable
          onPress={() => {
            app.resetDemo();
            router.replace('/');
          }}
          style={styles.reset}
        >
          <Text style={styles.resetText}>Reset onboarding</Text>
        </Pressable>
        <Text style={styles.note}>
          Clears local demo state and returns to the splash screen.
        </Text>
      </Group>

      <Group title="Photo credits">
        <Text style={styles.credits}>{PHOTO_CREDITS}</Text>
      </Group>
    </ScrollView>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 99,
    overflow: 'hidden',
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: colors.white,
    fontFamily: fonts.serif,
    fontSize: 28,
  },
  name: { fontFamily: fonts.serif, fontSize: 26, color: colors.ink },
  meta: { color: colors.muted, fontSize: 14, fontFamily: fonts.sans },
  sectionTitle: {
    fontFamily: fonts.serif,
    fontSize: 30,
    marginTop: 22,
    color: colors.ink,
  },
  group: {
    marginTop: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    padding: 16,
  },
  groupTitle: {
    fontSize: 12,
    fontFamily: fonts.sansBold,
    color: colors.muted,
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
  },
  rowLabel: { color: colors.muted, fontSize: 14.5, fontFamily: fonts.sans },
  rowValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 14.5,
    fontFamily: fonts.sans,
    color: colors.ink,
  },
  note: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 8,
    fontFamily: fonts.sans,
    lineHeight: 18,
  },
  fyRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  reset: {
    alignSelf: 'flex-start',
    backgroundColor: colors.ink,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  resetText: {
    color: colors.white,
    fontFamily: fonts.sansSemi,
    fontSize: 15,
  },
  credits: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 18,
    fontFamily: fonts.sans,
  },
});
