import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { GENERATING_COPY } from '@/src/components/selfie/FutureYouViews';
import { useFutureYou } from '@/src/components/selfie/useFutureYou';
import { ONBOARDING_STEPS } from '@/src/data/onboarding';
import { track } from '@/src/services/analytics/track';
import { useApp } from '@/src/state/AppContext';
import type { OnboardingStep } from '@/src/types';

import { HeroScreen } from './HeroScreen';
import { StepShell, type StepFooter } from './StepShell';
import { AboutStep } from './steps/AboutStep';
import { AreasStep } from './steps/AreasStep';
import { DropzoneStep } from './steps/DropzoneStep';
import {
  BreakdownStep,
  BuildingStep,
  ConfirmStep,
  LoveStep,
  PrefsStep,
  RemindersStep,
  TastesStep,
  TrialStep,
  WhyStep,
} from './steps/GoalSteps';
import { SelfieStep } from './steps/SelfieStep';
import { Enter, ob } from './ui';

export function OnboardingFlow() {
  const app = useApp();
  const step = app.onboardingStep;
  const index = ONBOARDING_STEPS.indexOf(step);
  const total = ONBOARDING_STEPS.length;

  // Which way we are travelling, so the next step slides in from that side.
  const [nav, setNav] = useState<{ index: number; direction: 1 | -1 }>({ index, direction: 1 });
  if (nav.index !== index) setNav({ index, direction: index > nav.index ? 1 : -1 });

  // The selfie step's flow lives here so the footer button and the step body share one state.
  const fy = useFutureYou('onboarding');
  const [builtStep, setBuiltStep] = useState<OnboardingStep | null>(null);
  const onBuilt = useCallback(() => setBuiltStep('building'), []);

  useEffect(() => {
    track('onboarding_step_viewed', { step, index });
  }, [step, index]);

  const next = () => {
    track('onboarding_step_completed', { step });
    if (index === total - 1) track('onboarding_completed');
    if (step === 'building') setBuiltStep(null);
    if (step === 'selfie') fy.leave();
    app.nextOnboarding();
  };
  /** "Skip for now": the step is left as it is and the flow moves on. */
  const skip = () => {
    track('onboarding_step_skipped', { step });
    // Whatever the selfie step was doing is dropped: nothing it finishes later is kept.
    if (step === 'selfie') fy.skip();
    app.nextOnboarding();
  };
  const back = () => {
    setBuiltStep(null);
    if (step === 'selfie') fy.leave();
    app.backOnboarding();
  };

  if (step === 'welcome' || step === 'swap') {
    return (
      <View style={styles.hero}>
        <StatusBar style="light" />
        <HeroScreen step={step} index={index} total={total} onNext={next} onBack={back} />
      </View>
    );
  }

  const footer: StepFooter = { label: step === 'trial' ? 'See plans' : 'Continue', onPress: next };

  if (step === 'about') {
    if (!app.city.trim()) footer.hint = 'Type your city to continue';
    else if (app.languages.length < 1) footer.hint = 'Pick at least one language';
    footer.disabled = !!footer.hint;
  }
  if (step === 'areas') {
    footer.disabled = app.areas.length < 3 || app.areas.length > 6;
    footer.hint = `${app.areas.length} of 6 picked`;
  }
  if (step === 'dropzone') {
    footer.disabled = app.goalIds.length < 1;
    footer.onSkip = skip;
    if (footer.disabled) footer.hint = 'Drop at least one thing to continue';
  }
  if (step === 'selfie') {
    // Optional, always: the skip link works while idle, while generating and after a failure.
    footer.onSkip = skip;
    if (fy.status !== 'ready') {
      // One primary action at a time: make the pictures first, then continue.
      footer.label = fy.status === 'generating' ? GENERATING_COPY : fy.status === 'failed' && fy.error?.retryable ? 'Try again' : 'Create my future me';
      footer.disabled = !fy.canGenerate;
      footer.hint = fy.hint;
      footer.onPress = () => void fy.generate();
    }
  }
  if (step === 'building') footer.disabled = builtStep !== 'building';

  const body = (() => {
    switch (step) {
      case 'about':
        return <AboutStep />;
      case 'areas':
        return <AreasStep />;
      case 'dropzone':
        return <DropzoneStep />;
      case 'love':
        return <LoveStep />;
      case 'confirm':
        return <ConfirmStep />;
      case 'why':
        return <WhyStep />;
      case 'breakdown':
        return <BreakdownStep />;
      case 'selfie':
        return <SelfieStep fy={fy} />;
      case 'prefs':
        return <PrefsStep />;
      case 'tastes':
        return <TastesStep />;
      case 'building':
        return <BuildingStep onDone={onBuilt} />;
      case 'reminders':
        return <RemindersStep />;
      case 'trial':
        return <TrialStep />;
      default:
        return null;
    }
  })();

  return (
    <View style={styles.flex}>
      <StatusBar style="dark" />
      <Enter duration={320} style={styles.flex}>
        <StepShell
          stepKey={step}
          index={index}
          total={total}
          direction={nav.direction}
          onBack={back}
          footer={footer}
          toast={app.toast}
        >
          {body}
        </StepShell>
      </Enter>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { flex: 1, backgroundColor: ob.heroInk },
});
