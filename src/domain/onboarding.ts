export type OnboardingStep =
  | 'welcome'
  | 'swap'
  | 'about'
  | 'areas'
  | 'dropzone'
  | 'love'
  | 'confirm'
  | 'why'
  | 'breakdown'
  | 'selfie'
  | 'prefs'
  | 'tastes'
  | 'building'
  | 'reminders'
  | 'trial';

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  'welcome',
  'swap',
  'about',
  'areas',
  'dropzone',
  'love',
  'confirm',
  'why',
  'breakdown',
  'selfie',
  'prefs',
  'tastes',
  'building',
  'reminders',
  'trial',
];

/** Which top level screen the app is on. */
export type AppPhase = 'splash' | 'onboarding' | 'paywall' | 'winback' | 'app';

export const APP_PHASES: readonly AppPhase[] = ['splash', 'onboarding', 'paywall', 'winback', 'app'];

/** Where the user is in the app. Stored, so a reload resumes at the same place. */
export type Progress = {
  phase: AppPhase;
  step: OnboardingStep;
};

export function initialProgress(): Progress {
  return { phase: 'splash', step: 'welcome' };
}

export function stepIndex(step: OnboardingStep): number {
  return ONBOARDING_STEPS.indexOf(step);
}

/** The next onboarding step, or the paywall after the last one. */
export function advance(progress: Progress): Progress {
  const i = stepIndex(progress.step);
  if (i < ONBOARDING_STEPS.length - 1) return { ...progress, step: ONBOARDING_STEPS[i + 1] };
  return { ...progress, phase: 'paywall' };
}

/** The previous onboarding step, or the splash before the first one. */
export function retreat(progress: Progress): Progress {
  const i = stepIndex(progress.step);
  if (i > 0) return { ...progress, step: ONBOARDING_STEPS[i - 1] };
  return { ...progress, phase: 'splash' };
}

export function hasFinishedOnboarding(progress: Progress): boolean {
  return progress.phase === 'app';
}
