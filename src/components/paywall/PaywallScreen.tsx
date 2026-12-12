import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlanCard } from '@/src/components/paywall/PlanCard';
import { Timeline } from '@/src/components/paywall/Timeline';
import { Btn, Chip, Em, H1, Sub, Toast } from '@/src/components/ui/primitives';
import { getGoal } from '@/src/data/goals';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { PlanId } from '@/src/types';

export function PaywallScreen({ mode }: { mode: 'paywall' | 'winback' }) {
  const insets = useSafeAreaInsets();
  const app = useApp();
  const offers =
    mode === 'winback'
      ? [app.services.subscriptions.getWinbackOffer(app.region)]
      : app.services.subscriptions.getOffers(app.region);
  const [buying, setBuying] = useState<'confirm' | 'busy' | 'done' | ''>('');

  const selected =
    mode === 'winback'
      ? offers[0]
      : offers.find((o) => o.id === app.selectedPlan) ?? offers[0];

  const buy = () => setBuying('confirm');
  const confirmBuy = async () => {
    setBuying('busy');
    const status = await app.services.subscriptions.purchase(
      selected.id,
      app.region,
    );
    app.setSubscription(status);
    setBuying('done');
    setTimeout(() => {
      setBuying('');
      app.setPhase('app');
    }, 1000);
  };

  const close = () => {
    if (mode === 'paywall') {
      app.setPhase('winback');
    } else {
      // Soft close still lets them into the app for the demo board-only free tier
      app.setPhase('app');
      app.showToast('Board stays free. Scroll needs Plus.');
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.topRow}>
        <Pressable onPress={close} style={styles.close}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
        <View style={styles.region}>
          <Chip
            label="US"
            on={app.region === 'US'}
            onPress={() => app.setRegion('US')}
          />
          <Chip
            label="Argentina"
            on={app.region === 'AR'}
            onPress={() => app.setRegion('AR')}
          />
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 20 }}>
        <View style={styles.thumbs}>
          {(app.goalIds.length ? app.goalIds : (['tango', 'paris', 'run'] as const))
            .slice(0, 4)
            .map((g) => {
              const goal = getGoal(g);
              const src =
                app.futureYouReady && app.futureYouOn && goal.fy ? goal.fy : goal.img;
              return (
                <Image
                  key={g}
                  source={src}
                  style={styles.thumb}
                  contentFit="cover"
                />
              );
            })}
        </View>

        <H1>
          {mode === 'winback' ? (
            <>
              One softer offer, <Em>no countdown</Em>
            </>
          ) : (
            <>
              Keep your 2027 board <Em>moving</Em>
            </>
          )}
        </H1>
        <Sub>
          {app.goalIds.length || 3} goals, a plan, and an endless scroll built for them.
        </Sub>

        {mode === 'paywall' ? <Timeline days={app.remDays} compact /> : null}

        <View style={{ gap: 10, marginTop: mode === 'winback' ? 18 : 0 }}>
          {offers.map((o) => (
            <PlanCard
              key={o.id}
              on={selected.id === o.id}
              onPress={() => app.setSelectedPlan(o.id as PlanId)}
              title={o.title}
              price={o.priceLabel}
              note={o.note}
              badge={o.badge}
            />
          ))}
        </View>

        <Text style={styles.legal}>
          {selected.trialDays
            ? `Free for ${selected.trialDays} days, then ${selected.priceLabel}. Renews automatically unless cancelled at least 24 hours before the end of the period.`
            : `${selected.priceLabel}. Renews automatically unless cancelled.`}{' '}
          Terms · Privacy ·{' '}
          <Text
            style={styles.link}
            onPress={async () => {
              const restored = await app.services.subscriptions.restore();
              app.showToast(
                restored
                  ? 'Purchases restored'
                  : 'Restore purchases (simulated): nothing to restore',
              );
            }}
          >
            Restore purchases
          </Text>
        </Text>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Btn label={selected.cta} onPress={buy} />
        {mode === 'paywall' ? (
          <Pressable
            onPress={() => app.setPhase('onboarding')}
            style={{ marginTop: 10 }}
          >
            <Text style={styles.back}>Back</Text>
          </Pressable>
        ) : (
          <Pressable onPress={close} style={{ marginTop: 10 }}>
            <Text style={styles.back}>Not now</Text>
          </Pressable>
        )}
      </View>

      <Modal visible={!!buying} transparent animationType="fade">
        <View style={styles.sheetBg}>
          <View style={styles.sheet}>
            {buying === 'confirm' ? (
              <View>
                <Text style={styles.demoTag}>DEMO PURCHASE, NO CHARGE</Text>
                <Text style={styles.sheetTitle}>
                  ScrollOnward Plus, {selected.title}
                </Text>
                <Text style={styles.sheetBody}>
                  {selected.trialDays
                    ? `${selected.trialDays} days free, then ${selected.priceLabel}`
                    : selected.priceLabel}
                  . In the real app this is the App Store purchase sheet via RevenueCat.
                </Text>
                <View style={{ marginTop: 16 }}>
                  <Btn label="Confirm (simulated)" onPress={confirmBuy} />
                </View>
                <Pressable onPress={() => setBuying('')} style={{ marginTop: 10 }}>
                  <Text style={styles.back}>Cancel</Text>
                </Pressable>
              </View>
            ) : buying === 'busy' ? (
              <Text style={styles.sheetBody}>Processing...</Text>
            ) : (
              <View>
                <Text style={styles.sheetTitle}>
                  You&apos;re in, {app.name || 'friend'}
                </Text>
                <Text style={styles.sheetBody}>Your scroll is ready.</Text>
              </View>
            )}
          </View>
        </View>
      </Modal>
      <Toast message={app.toast} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  topRow: {
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: colors.ink, fontSize: 14 },
  region: { flexDirection: 'row', gap: 6 },
  thumbs: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  thumb: { flex: 1, height: 70, borderRadius: 12 },
  legal: {
    fontSize: 11.5,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 17,
    fontFamily: fonts.sans,
  },
  link: { textDecorationLine: 'underline' },
  footer: { paddingHorizontal: 22, paddingTop: 8 },
  back: {
    textAlign: 'center',
    fontSize: 14,
    color: colors.muted,
    fontFamily: fonts.sans,
  },
  sheetBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
  },
  demoTag: {
    fontSize: 13,
    color: colors.muted,
    fontFamily: fonts.sansSemi,
    textAlign: 'center',
  },
  sheetTitle: {
    fontFamily: fonts.serif,
    fontSize: 24,
    marginTop: 8,
    textAlign: 'center',
    color: colors.ink,
  },
  sheetBody: {
    color: colors.muted,
    marginTop: 6,
    fontSize: 14,
    textAlign: 'center',
    fontFamily: fonts.sans,
    lineHeight: 20,
  },
});
