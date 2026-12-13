import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ONBOARDING_STEPS } from '@/src/data/onboarding';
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

  const [fyBusy, setFyBusy] = useState(false);
  const [builtStep, setBuiltStep] = useState<OnboardingStep | null>(null);
  const onBuilt = useCallback(() => setBuiltStep('building'), []);

  const next = () => {
    if (step === 'building') setBuiltStep(null);
    app.nextOnboarding();
  };
  const back = () => {
    setBuiltStep(null);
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
    footer.onSkip = next;
    if (footer.disabled) footer.hint = 'Drop at least one thing to continue';
  }
  if (step === 'selfie') {
    footer.onSkip = next;
    if (!app.futureYouReady) {
      // One primary action at a time: make the pictures first, then continue.
      footer.label = fyBusy ? 'Creating your future you...' : 'Create my future me';
      footer.disabled = app.selfieShots < 2 || !app.selfieConsent || fyBusy;
      if (app.selfieShots < 2) footer.hint = 'Add at least 2 photos';
      else if (!app.selfieConsent) footer.hint = 'Tick the box to agree';
      footer.onPress = async () => {
        setFyBusy(true);
        await app.services.images.generateFutureYou(app.goalIds);
        app.setFutureYouReady(true);
        setFyBusy(false);
      };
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
        return <SelfieStep busy={fyBusy} />;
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
