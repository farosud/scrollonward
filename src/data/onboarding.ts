import type { OnboardingStep } from '@/src/types';

export const ONBOARDING_STEPS: OnboardingStep[] = [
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

export const AGE_RANGES = ['18 to 24', '25 to 34', '35 to 44', '45+'] as const;

/** Multi-select on the About you step. At least one is required. */
export const LANGUAGES = [
  'English',
  'Spanish',
  'Portuguese',
  'French',
  'Italian',
  'German',
] as const;

/** The city is typed freely (city level, never GPS). This is only the hint. */
export const CITY_PLACEHOLDER = 'Mendoza, Argentina';

export const REMINDER_TIMES = ['08:00', '13:00', '21:00'] as const;
export const TRIAL_REMINDER_DAYS = [2, 3] as const;

export const WIN_OPTIONS = [
  'Dance a full tanda at a milonga',
  'Take 10 classes',
  'Perform at a student show',
] as const;

export const WHY_OPTIONS = [
  'I want to feel at home in my own city',
  'I want something that is not a screen',
  'I want to meet new people',
] as const;

export const FEEL_OPTIONS = [
  'Short clips, fast',
  'Longer lessons, calm',
  'A mix of both',
] as const;

export const MORE_OPTIONS = [
  'Local classes',
  'Beginner lessons',
  'Travel ideas',
  'Science tidbits',
  'Creators',
  'Recaps',
] as const;

export const TASTE_OPTIONS = [
  'Short clips',
  'Lessons',
  'Full courses',
  'Podcasts',
  'Reading',
  'Local places',
  'Events',
  'Tips',
] as const;

export const AVOID_OPTIONS = ['Diet culture', 'Hustle talk', 'Loud music'] as const;
