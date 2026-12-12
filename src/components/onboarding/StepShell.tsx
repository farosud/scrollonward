import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts } from '@/src/theme/colors';

import { TopBar } from './TopBar';
import { Enter, OnboardingToast, PrimaryButton, TextButton, ob } from './ui';

export type StepFooter = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** One quiet line above the button: what is missing, or a running count. */
  hint?: string;
  onSkip?: () => void;
};

/**
 * Frame for every question step: progress on top, a scrolling body that slides
 * in from the side you are travelling toward, and one pinned primary action.
 */
export function StepShell({
  stepKey,
  index,
  total,
  direction,
  onBack,
  footer,
  toast,
  children,
}: {
  stepKey: string;
  index: number;
  total: number;
  /** 1 when moving forward, -1 when going back. */
  direction: 1 | -1;
  onBack: () => void;
  footer: StepFooter;
  toast: string;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 4 }]}>
      <View style={styles.column}>
        <TopBar index={index} total={total} onBack={onBack} />
      </View>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          key={stepKey}
          style={styles.flex}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <Enter dx={direction * 28} duration={360} style={styles.column}>
            <View style={styles.body}>{children}</View>
          </Enter>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + 4 }]}>
          <LinearGradient
            colors={['rgba(250,248,244,0)', colors.bg]}
            style={styles.fade}
            pointerEvents="none"
          />
          <View style={styles.column}>
            <View style={styles.footerInner}>
              {footer.hint ? (
                <Text key={footer.hint} style={styles.hint}>
                  {footer.hint}
                </Text>
              ) : null}
              <PrimaryButton
                label={footer.label}
                onPress={footer.onPress}
                disabled={footer.disabled}
              />
              {footer.onSkip ? (
                <View style={{ marginTop: 8 }}>
                  <TextButton label="Skip for now" onPress={footer.onSkip} />
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
      <OnboardingToast message={toast} top={insets.top + 64} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  column: { width: '100%', maxWidth: ob.maxWidth, alignSelf: 'center' },
  scroll: { paddingTop: 12, paddingBottom: 28 },
  body: { paddingHorizontal: ob.gutter },
  footer: { backgroundColor: colors.bg, paddingTop: 4 },
  fade: { position: 'absolute', left: 0, right: 0, top: -28, height: 28 },
  footerInner: { paddingHorizontal: ob.gutter },
  hint: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
    marginBottom: 10,
  },
});
