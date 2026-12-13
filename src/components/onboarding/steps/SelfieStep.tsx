import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Images } from '@/src/data/images';
import { useApp } from '@/src/state/AppContext';
import { colors, fonts } from '@/src/theme/colors';

import { Card, CheckGlyph, Em, Enter, Helper, Lede, OutlineButton, Title } from '../ui';

export function SelfieStep({ busy }: { busy: boolean }) {
  const app = useApp();
  const [flash, setFlash] = useState(false);

  return (
    <View>
      <Title size={30}>
        Add your face to <Em>your 2027</Em>
      </Title>
      <Lede>Optional. We place you inside your goals, like dancing tango or in Paris.</Lede>
      {!app.futureYouReady ? (
        <View>
          <View style={styles.camera}>
            {app.selfieShots > 0 ? (
              <Image source={Images.selfie} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <View style={styles.faceGuide} />
            )}
            {flash ? <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.white }]} /> : null}
            {busy ? (
              <View style={[StyleSheet.absoluteFill, styles.busy]}>
                <Text style={styles.busyText}>Creating your future you...</Text>
              </View>
            ) : null}
            <Text style={styles.camMeta}>
              Simulated camera · {app.selfieShots} of 2 to 4 photos
            </Text>
          </View>
          <View style={styles.actions}>
            <OutlineButton
              style={{ flex: 1 }}
              label="Take a selfie"
              onPress={() => {
                setFlash(true);
                setTimeout(() => setFlash(false), 180);
                app.setSelfieShots((s) => Math.min(4, s + 1));
              }}
            />
            <OutlineButton
              style={{ flex: 1 }}
              label="Upload photos"
              onPress={() => app.setSelfieShots(3)}
            />
          </View>
          <Helper>
            Good light, face toward the camera, no sunglasses, only you in the photo. 18+ only.
          </Helper>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: app.selfieConsent }}
            onPress={() => app.setSelfieConsent(!app.selfieConsent)}
          >
            <Card tone="yellow" style={styles.consent}>
              <View style={[styles.check, app.selfieConsent && { backgroundColor: colors.ink }]}>
                {app.selfieConsent ? <CheckGlyph size={12} /> : null}
              </View>
              <Text style={styles.consentText}>
                I agree that my photos are sent to our image AI partner only to make my 2027
                pictures. They are never used to train models, and I can delete them any time.
              </Text>
            </Card>
          </Pressable>
        </View>
      ) : (
        <Enter dy={14} style={{ marginTop: 22 }}>
          <View style={styles.fyGrid}>
            {[Images.fy_tango, Images.fy_paris, Images.fy_run, Images.fy_mountains].map((src, i) => (
              <View key={i} style={styles.fyTile}>
                <Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" />
                <View style={styles.fyBadge}>
                  <Text style={styles.fyBadgeText}>YOU IN 2027</Text>
                </View>
              </View>
            ))}
          </View>
          <Helper center>Illustrated placeholder faces. Real AI images would be labeled.</Helper>
        </Enter>
      )}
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
  busy: { backgroundColor: 'rgba(20,20,20,0.6)', alignItems: 'center', justifyContent: 'center' },
  busyText: { color: colors.white, fontFamily: fonts.sansSemi, fontSize: 15 },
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
