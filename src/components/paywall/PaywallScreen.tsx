import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Benefits } from '@/src/components/paywall/Benefits';
import { BoardFan } from '@/src/components/paywall/BoardFan';
import { PlanCard } from '@/src/components/paywall/PlanCard';
import { Timeline } from '@/src/components/paywall/Timeline';
import { RESTORE_MESSAGES, useOfferings, useRestorePurchases } from '@/src/components/paywall/usePurchases';
import { Em, Toast } from '@/src/components/ui/primitives';
import { track } from '@/src/services/analytics/track';
import { hasPlus } from '@/src/services/purchases/entitlement';
import { paywallOffers, winbackOffers, type OfferRow, type PlanOffer } from '@/src/services/purchases/offers';
import { PurchasesError, isPurchasesError, type CustomerInfo, type PurchasesErrorCode } from '@/src/services/purchases/types';
import { getServices } from '@/src/services/registry';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';
import type { Region } from '@/src/types';

/** Where the paywall was opened from. Only onboarding leads on to the win-back. */
export type PaywallSource = 'onboarding' | 'gate' | 'profile';

/** What the person reads when a purchase did not go through. Nothing was charged, and it says so. */
const FAILURE: Record<Exclude<PurchasesErrorCode, 'cancelled'>, string> = {
  network: 'The store did not answer. Nothing was charged.',
  store_problem: 'The store could not finish this right now. Nothing was charged.',
  already_purchased: 'This plan is already on your account. Restore purchases brings it back.',
  unknown: 'That did not go through. Nothing was charged.',
};

const REGIONS: { id: Region; label: string; a11y: string }[] = [
  { id: 'US', label: 'US', a11y: 'Show United States prices' },
  { id: 'AR', label: 'Argentina', a11y: 'Show Argentina prices' },
];

/** Primary button copy. Trial length and price always come from the offer. */
function ctaLabel(offer: PlanOffer): string {
  if (offer.id === 'monthly') return 'Subscribe monthly';
  return offer.cta;
}

/** One line of plain terms shown right under the button. */
function termsLine(offer: PlanOffer): string {
  return offer.trialDays
    ? `${offer.trialDays} days free, then ${offer.priceLabel}. Cancel anytime.`
    : `${offer.priceLabel}. Cancel anytime.`;
}

function planName(offer: PlanOffer): string {
  return offer.id === 'monthly' ? 'monthly' : 'annual';
}

function badgeFor(offer: PlanOffer): string | undefined {
  if (offer.id === 'annual') {
    return offer.badge ? `Best value · ${offer.badge}` : 'Best value';
  }
  return offer.badge;
}

/**
 * The paywall. Plans and prices come from the store's offerings for the region,
 * a purchase goes through the store, and the entitlement it answers with is
 * what the app stores. `onClose` and `onDone` are for a paywall opened from
 * inside the app (a gate, Profile): without them it is the onboarding paywall,
 * which leads to the win-back once and then into the app.
 */
export function PaywallScreen({
  mode,
  source = 'onboarding',
  onClose,
  onDone,
}: {
  mode: 'paywall' | 'winback';
  source?: PaywallSource;
  onClose?: () => void;
  onDone?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const app = useApp();
  const { offerings, status: plansStatus, reload } = useOfferings(app.region);
  const rows: OfferRow[] = mode === 'winback' ? winbackOffers(offerings, app.region) : paywallOffers(offerings, app.region);
  const [buying, setBuying] = useState<'confirm' | 'busy' | 'done' | 'error' | ''>('');
  const [failure, setFailure] = useState('');
  const restorer = useRestorePurchases();

  const row: OfferRow | undefined = mode === 'winback' ? rows[0] : (rows.find((r) => r.offer.id === app.selectedPlan) ?? rows[0]);
  const selected = row?.offer;

  const futureYou = app.futureYouReady && app.futureYouOn;
  // On short screens the plan cards scroll with the page so the sheet stays small.
  const plansInSheet = height >= 720;

  // Nothing from a purchase that ends after the screen is gone may touch it.
  const mounted = useRef(true);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (doneTimer.current) clearTimeout(doneTimer.current);
    };
  }, []);

  const shownIn = useRef(app.region);
  useEffect(() => {
    track('paywall_shown', { mode, source, region: shownIn.current });
  }, [mode, source]);

  const finish = () => {
    if (onDone) onDone();
    else app.setPhase('app');
  };

  /** The store said yes: keep the entitlement, count it, then move on. */
  const succeed = (customerInfo: CustomerInfo, bought: OfferRow | null) => {
    const state = app.applyCustomerInfo(customerInfo);
    if (bought) {
      const { product } = bought.pkg;
      if (state.status === 'trial') {
        track('trial_started', { plan: bought.offer.id, trial_days: bought.offer.trialDays, region: app.region, price: product.price });
      }
      track('purchase_completed', { plan: bought.offer.id, region: app.region, price: product.price, currency: product.currencyCode });
    }
    if (!mounted.current) return;
    setBuying('done');
    doneTimer.current = setTimeout(() => {
      setBuying('');
      finish();
    }, 1000);
  };

  const buy = () => {
    if (row) setBuying('confirm');
  };
  const confirmBuy = async () => {
    if (!row) return;
    const buyingRow = row;
    const plan = buyingRow.offer.id;
    setBuying('busy');
    try {
      const { customerInfo } = await getServices().purchases.purchasePackage(buyingRow.pkg);
      succeed(customerInfo, buyingRow);
    } catch (e) {
      const error = isPurchasesError(e) ? e : new PurchasesError('unknown');
      if (error.userCancelled) {
        // Closing the store sheet is a choice, not a failure: back to the plans, no message.
        track('purchase_cancelled', { plan });
        if (mounted.current) setBuying('');
        return;
      }
      const code = error.code as Exclude<PurchasesErrorCode, 'cancelled'>;
      track('purchase_failed', { plan, code });
      // The account already owns this plan: nothing to buy, they are in.
      if (code === 'already_purchased' && error.customerInfo && hasPlus(error.customerInfo)) {
        succeed(error.customerInfo, null);
        return;
      }
      if (!mounted.current) return;
      setFailure(FAILURE[code] ?? FAILURE.unknown);
      setBuying('error');
    }
  };
  const cancelBuy = () => {
    if (selected) track('purchase_cancelled', { plan: selected.id });
    setBuying('');
  };

  const close = () => {
    track('paywall_closed', { mode });
    if (onClose) {
      onClose();
    } else if (mode === 'paywall') {
      app.setPhase('winback');
    } else {
      // Soft close still lets them into the app. app/index.tsx opens it on the board: the feed is locked without Plus.
      app.setPhase('app');
      if (!app.isPro) app.showToast('Board stays free. Scroll needs Plus.');
    }
  };

  const restore = async () => {
    const outcome = await restorer.restore();
    if (!outcome) return;
    app.showToast(RESTORE_MESSAGES[outcome]);
    if (outcome === 'restored' && mounted.current) finish();
  };

  const plans = rows.length ? (
    <View accessibilityRole="radiogroup" style={styles.plans}>
      {rows.map(({ offer: o }) => (
        <PlanCard
          key={o.id}
          on={selected?.id === o.id}
          onPress={() => {
            app.setSelectedPlan(o.id);
            track('plan_selected', { plan: o.id });
          }}
          title={o.title}
          price={o.priceLabel}
          note={o.note}
          badge={badgeFor(o)}
        />
      ))}
    </View>
  ) : plansStatus === 'error' ? (
    <View style={styles.plansState}>
      <Text style={styles.plansStateText}>The plans did not load.</Text>
      <Pressable onPress={reload} accessibilityRole="button" accessibilityLabel="Try loading the plans again" hitSlop={6}>
        <Text style={styles.link}>Try again</Text>
      </Pressable>
    </View>
  ) : (
    <View style={styles.plansState} accessibilityRole="progressbar" accessibilityLabel="Loading plans">
      <ActivityIndicator color={colors.ink} />
      <Text style={styles.plansStateText}>Loading plans...</Text>
    </View>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 6 }]}>
      <View style={styles.topRow}>
        {mode === 'paywall' && source === 'onboarding' ? (
          <Pressable
            onPress={() => app.setPhase('onboarding')}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            style={styles.roundBtn}
          >
            <Ionicons name="chevron-back" size={20} color={colors.ink} />
          </Pressable>
        ) : (
          <View style={styles.roundBtnSpacer} />
        )}

        <View style={styles.segment} accessibilityRole="radiogroup">
          {REGIONS.map((r) => {
            const on = app.region === r.id;
            return (
              <Pressable
                key={r.id}
                onPress={() => app.setRegion(r.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on, checked: on }}
                accessibilityLabel={r.a11y}
                testID={`region-${r.id}`}
                style={[styles.segmentItem, on && styles.segmentItemOn]}
              >
                <Text style={[styles.segmentText, on && styles.segmentTextOn]}>
                  {r.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel={mode === 'paywall' ? 'Close, maybe later' : 'Not now'}
          testID="paywall-close"
          hitSlop={8}
          style={styles.roundBtn}
        >
          <Ionicons name="close" size={20} color={colors.ink} />
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
              >
        <View style={styles.column}>
          <BoardFan goalIds={app.goalIds} futureYou={futureYou} />

          <Text style={styles.eyebrow}>
            {mode === 'winback' ? 'A SOFTER OFFER' : 'SCROLLONWARD PLUS'}
          </Text>
          <Text accessibilityRole="header" style={styles.h1}>
            {mode === 'winback' ? (
              <>
                One softer offer,{'\n'}
                <Em>no countdown</Em>
              </>
            ) : (
              <>
                Keep your 2027{'\n'}board <Em>moving</Em>
              </>
            )}
          </Text>
          <View style={styles.benefits}>
            <Benefits
              goalIds={app.goalIds}
              planItems={app.planItems}
              city={app.city}
              localCards={app.localCards}
              futureYou={futureYou}
            />
          </View>

          {selected?.trialDays ? (
            <View style={styles.trialCard}>
              <Text style={styles.cardLabel}>
                HOW YOUR {selected.trialDays}-DAY FREE TRIAL WORKS
              </Text>
              <Timeline
                days={app.remDays}
                compact
                trialDays={selected.trialDays}
                priceLabel={selected.priceLabel}
                planName={planName(selected)}
              />
            </View>
          ) : null}

          {!plansInSheet ? <View style={styles.plansInline}>{plans}</View> : null}

          {selected ? (
            <Text style={styles.legal}>
              {selected.trialDays
                ? `Free for ${selected.trialDays} days, then ${selected.priceLabel}. `
                : `${selected.priceLabel}. `}
              Renews automatically unless cancelled at least 24 hours before the end of the
              period. Manage or cancel any time in your App Store settings.
            </Text>
          ) : null}
        </View>
      </ScrollView>

      {/* Messages sit just above the sheet, clear of the plans and the button in it. */}
      <View style={styles.toastAnchor} pointerEvents="none">
        <Toast message={app.toast} bottom={12} />
      </View>

      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 2 }]}>
        <View style={styles.column}>
          {plansInSheet ? plans : null}

          {selected ? (
            <>
              <View style={styles.reassure}>
                <Ionicons name="shield-checkmark" size={15} color="#1f7a4d" />
                <Text style={styles.reassureText}>
                  {selected.trialDays ? 'No payment due now' : 'Cancel anytime'}
                </Text>
              </View>

              <Pressable
                onPress={buy}
                accessibilityRole="button"
                accessibilityLabel={`${ctaLabel(selected)}. ${termsLine(selected)}`}
                testID="paywall-cta"
                style={({ pressed }) => [styles.cta, pressed && { opacity: 0.86 }]}
              >
                <Text style={styles.ctaText}>{ctaLabel(selected)}</Text>
              </Pressable>
              <Text style={styles.terms}>{termsLine(selected)}</Text>
            </>
          ) : null}

          <View style={styles.links}>
            <Pressable
              onPress={restore}
              disabled={restorer.status === 'busy'}
              accessibilityRole="button"
              accessibilityLabel="Restore purchases"
              accessibilityState={{ busy: restorer.status === 'busy' }}
              hitSlop={6}
            >
              <Text style={styles.link}>{restorer.status === 'busy' ? 'Restoring...' : 'Restore purchases'}</Text>
            </Pressable>
            <Text style={styles.linkDot}>·</Text>
            <Pressable
              onPress={() => app.showToast('Terms of Use open here in the real app')}
              accessibilityRole="link"
              accessibilityLabel="Terms of Use"
              hitSlop={6}
            >
              <Text style={styles.link}>Terms</Text>
            </Pressable>
            <Text style={styles.linkDot}>·</Text>
            <Pressable
              onPress={() => app.showToast('Privacy Policy opens here in the real app')}
              accessibilityRole="link"
              accessibilityLabel="Privacy Policy"
              hitSlop={6}
            >
              <Text style={styles.link}>Privacy</Text>
            </Pressable>
            {mode === 'winback' ? (
              <>
                <Text style={styles.linkDot}>·</Text>
                <Pressable
                  onPress={close}
                  accessibilityRole="button"
                  accessibilityLabel="Not now"
                  testID="paywall-not-now"
                  hitSlop={6}
                >
                  <Text style={styles.link}>Not now</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      </View>

      <Modal
        visible={!!buying}
        transparent
        animationType="fade"
        onRequestClose={() => (buying === 'confirm' ? cancelBuy() : buying === 'error' ? setBuying('') : undefined)}
      >
        <View style={styles.modalBg}>
          <View
            style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
          >
            <View style={styles.column}>
              {buying === 'error' ? (
                <View>
                  <Text style={styles.modalTitle}>That did not go through</Text>
                  <Text style={styles.modalBody}>{failure}</Text>
                  <Pressable
                    onPress={confirmBuy}
                    accessibilityRole="button"
                    accessibilityLabel="Try the purchase again"
                    testID="paywall-retry"
                    style={({ pressed }) => [
                      styles.cta,
                      { marginTop: 18 },
                      pressed && { opacity: 0.86 },
                    ]}
                  >
                    <Text style={styles.ctaText}>Try again</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setBuying('')}
                    accessibilityRole="button"
                    accessibilityLabel="Not now"
                    style={styles.modalCancel}
                  >
                    <Text style={styles.modalCancelText}>Not now</Text>
                  </Pressable>
                </View>
              ) : buying === 'confirm' && selected ? (
                <View>
                  <View style={styles.demoTag}>
                    <Text style={styles.demoTagText}>DEMO PURCHASE, NO CHARGE</Text>
                  </View>
                  <Text style={styles.modalTitle}>ScrollOnward Plus, {selected.title}</Text>
                  <Text style={styles.modalBody}>
                    {selected.trialDays
                      ? `${selected.trialDays} days free, then ${selected.priceLabel}`
                      : selected.priceLabel}
                    . In the real app this is the App Store purchase sheet via RevenueCat.
                  </Text>
                  <Pressable
                    onPress={confirmBuy}
                    accessibilityRole="button"
                    accessibilityLabel="Confirm simulated purchase"
                    testID="paywall-confirm"
                    style={({ pressed }) => [
                      styles.cta,
                      { marginTop: 18 },
                      pressed && { opacity: 0.86 },
                    ]}
                  >
                    <Text style={styles.ctaText}>Confirm (simulated)</Text>
                  </Pressable>
                  <Pressable
                    onPress={cancelBuy}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel purchase"
                    style={styles.modalCancel}
                  >
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </Pressable>
                </View>
              ) : buying === 'busy' || buying === 'confirm' ? (
                <View style={styles.modalState}>
                  <ActivityIndicator color={colors.ink} />
                  <Text style={styles.modalBody}>Processing...</Text>
                </View>
              ) : (
                <View style={styles.modalState}>
                  <View style={styles.doneMark}>
                    <Ionicons name="checkmark" size={24} color={colors.white} />
                  </View>
                  <Text style={styles.modalTitle}>
                    You&apos;re in, {app.name || 'friend'}
                  </Text>
                  <Text style={styles.modalBody}>Your scroll is ready.</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  column: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  topRow: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 552,
    alignSelf: 'center',
    paddingBottom: 6,
  },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundBtnSpacer: { width: 40, height: 40 },
  segment: {
    flexDirection: 'row',
    backgroundColor: '#efeadf',
    borderRadius: 99,
    padding: 3,
  },
  segmentItem: {
    minHeight: 32,
    paddingHorizontal: 14,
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
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 22, paddingTop: 4, paddingBottom: 22 },
  eyebrow: {
    marginTop: 14,
    textAlign: 'center',
    fontFamily: fonts.sansSemi,
    fontSize: 11.5,
    letterSpacing: 1.4,
    color: '#8a6a2f',
  },
  h1: {
    marginTop: 6,
    fontFamily: fonts.serif,
    fontSize: 31,
    lineHeight: 36,
    letterSpacing: -0.2,
    textAlign: 'center',
    color: colors.ink,
  },
  benefits: { marginTop: 18 },
  trialCard: {
    marginTop: 28,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 22,
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  cardLabel: {
    fontFamily: fonts.sansSemi,
    fontSize: 11.5,
    letterSpacing: 1,
    color: colors.muted,
    marginBottom: 12,
  },
  plansInline: { marginTop: 22 },
  plans: { gap: 10 },
  plansState: { alignItems: 'center', gap: 8, paddingVertical: 18 },
  plansStateText: { fontFamily: fonts.sans, fontSize: 14, lineHeight: 20, color: colors.muted },
  legal: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 16,
    lineHeight: 17,
    fontFamily: fonts.sans,
  },
  toastAnchor: { height: 0, zIndex: 1 },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    paddingTop: 20,
    boxShadow: '0px -10px 30px rgba(60,40,10,0.08)',
  },
  reassure: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    marginBottom: 10,
  },
  reassureText: { fontFamily: fonts.sansMedium, fontSize: 13, color: '#3d3a34' },
  cta: {
    width: '100%',
    height: 56,
    borderRadius: 999,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { fontFamily: fonts.sansSemi, fontSize: 17, color: colors.white },
  terms: {
    marginTop: 8,
    textAlign: 'center',
    fontFamily: fonts.sans,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.muted,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  link: {
    fontFamily: fonts.sansMedium,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#5f5b53',
    textDecorationLine: 'underline',
  },
  linkDot: { color: '#a09a8d', fontSize: 12.5 },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 22,
  },
  demoTag: {
    alignSelf: 'center',
    backgroundColor: colors.softYellow,
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  demoTagText: {
    fontSize: 11.5,
    letterSpacing: 0.6,
    color: '#7a4b00',
    fontFamily: fonts.sansSemi,
  },
  modalTitle: {
    fontFamily: fonts.serif,
    fontSize: 25,
    lineHeight: 30,
    marginTop: 10,
    textAlign: 'center',
    color: colors.ink,
  },
  modalBody: {
    color: colors.muted,
    marginTop: 6,
    fontSize: 14.5,
    textAlign: 'center',
    fontFamily: fonts.sans,
    lineHeight: 21,
  },
  modalCancel: { marginTop: 6, paddingVertical: 10 },
  modalCancelText: {
    textAlign: 'center',
    fontSize: 15,
    color: colors.muted,
    fontFamily: fonts.sansMedium,
  },
  modalState: { alignItems: 'center', paddingVertical: 14, gap: 4 },
  doneMark: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1f7a4d',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
