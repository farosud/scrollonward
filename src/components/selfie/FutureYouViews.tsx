/**
 * The two faces of the selfie flow, shared by the onboarding step and Profile:
 * adding photos (a simulated camera, the consent box, and a kind word when
 * making the pictures did not work) and the pictures themselves.
 */
import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, CheckGlyph, Helper, OutlineButton } from '@/src/components/onboarding/ui';
import { Images } from '@/src/data/images';
import { getGoal } from '@/src/data/goals';
import { MAX_SELFIE_PHOTOS, MIN_SELFIE_PHOTOS } from '@/src/services/selfie/types';
import { colors, fonts } from '@/src/theme/colors';

import type { FutureYou } from './useFutureYou';

export const GENERATING_COPY = 'Creating your future you...';

export function FutureYouCapture({ fy }: { fy: FutureYou }) {
  const working = fy.status === 'adding' || fy.status === 'generating';
  return (
    <View>
      <View style={styles.camera}>
        {fy.photoCount > 0 ? (
          <Image source={Images.selfie} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <View style={styles.faceGuide} />
        )}
        {fy.adding === 'camera' ? <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.white }]} /> : null}
        {fy.status === 'generating' ? (
          <View style={[StyleSheet.absoluteFill, styles.busy]} accessibilityRole="progressbar" accessibilityLabel={GENERATING_COPY}>
            <Text style={styles.busyText}>{GENERATING_COPY}</Text>
            <Text style={styles.busyNote}>This takes a moment. You can skip and come back.</Text>
          </View>
        ) : null}
        <Text style={styles.camMeta}>
          Simulated camera · {fy.photoCount} of {MIN_SELFIE_PHOTOS} to {MAX_SELFIE_PHOTOS} photos
        </Text>
      </View>

      {fy.status === 'failed' && fy.error ? (
        <Card style={styles.failed}>
          <Text accessibilityLiveRegion="polite" style={styles.failedText}>
            {fy.error.message}
          </Text>
          {!fy.error.retryable ? (
            <View style={{ marginTop: 10 }}>
              <OutlineButton label="Choose other photos" onPress={fy.choosePhotosAgain} />
            </View>
          ) : null}
        </Card>
      ) : null}

      <View style={styles.actions}>
        <OutlineButton style={{ flex: 1 }} label="Take a selfie" disabled={working} onPress={() => void fy.addPhoto('camera')} />
        <OutlineButton style={{ flex: 1 }} label="Upload photos" disabled={working} onPress={() => void fy.addPhoto('library')} />
      </View>
      <Helper>
        Good light, face toward the camera, no sunglasses, only you in the photo. 18+ only.
      </Helper>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel="I agree to how my photos are used"
        accessibilityState={{ checked: fy.consent }}
        onPress={fy.toggleConsent}
      >
        <Card tone="yellow" style={styles.consent}>
          <View style={[styles.check, fy.consent && { backgroundColor: colors.ink }]}>
            {fy.consent ? <CheckGlyph size={12} /> : null}
          </View>
          <Text style={styles.consentText}>
            I agree that my photos are sent to our image AI partner only to make my 2027
            pictures. They are never used to train models, and I can delete them any time.
          </Text>
        </Card>
      </Pressable>
    </View>
  );
}

/** The pictures, two across, each named after its goal for screen readers. */
export function FutureYouGrid({ fy }: { fy: FutureYou }) {
  return (
    <View>
      <View style={styles.fyGrid}>
        {fy.results.map((r) => (
          <View key={r.goalId} style={styles.fyTile}>
            <Image
              source={r.uri ? { uri: r.uri } : r.image}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              accessibilityLabel={`Future you: ${getGoal(r.goalId).title}`}
            />
            <View style={styles.fyBadge}>
              <Text style={styles.fyBadgeText}>YOU IN 2027</Text>
            </View>
          </View>
        ))}
      </View>
      <Helper center>Illustrated placeholder faces. Real AI images would be labeled.</Helper>
    </View>
  );
}

const styles = StyleSheet.create({
  camera: {
    marginTop: 22,
    height: 220,
    borderRadius: 24,
    backgroundColor: '#1b1b1b',
    overflow: 'hidden',
  },
  faceGuide: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: 116,
    height: 150,
    marginLeft: -58,
    marginTop: -75,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.6)',
    borderRadius: 75,
  },
  busy: { backgroundColor: 'rgba(20,20,20,0.6)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  busyText: { color: colors.white, fontFamily: fonts.sansSemi, fontSize: 15 },
  busyNote: { color: 'rgba(255,255,255,0.78)', fontFamily: fonts.sans, fontSize: 12.5, marginTop: 6, textAlign: 'center' },
  camMeta: {
    position: 'absolute',
    left: 12,
    top: 12,
    color: colors.white,
    fontSize: 11.5,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
    overflow: 'hidden',
    fontFamily: fonts.sansMedium,
  },
  failed: { marginTop: 14 },
  failedText: { fontSize: 14.5, lineHeight: 20, fontFamily: fonts.sansMedium, color: colors.ink },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  consent: { marginTop: 14, flexDirection: 'row', gap: 12 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentText: { flex: 1, fontSize: 13.5, lineHeight: 19, fontFamily: fonts.sans, color: colors.ink },
  fyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  fyTile: { width: '47.5%', flexGrow: 1, height: 190, borderRadius: 18, overflow: 'hidden' },
  fyBadge: {
    position: 'absolute',
    left: 8,
    top: 8,
    backgroundColor: 'rgba(20,20,20,0.6)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  fyBadgeText: { color: colors.white, fontSize: 10, fontFamily: fonts.sansBold, letterSpacing: 0.6 },
});
