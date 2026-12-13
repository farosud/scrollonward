import type { LifeArea } from './goal';

/** Which storefront prices to show. */
export type Region = 'US' | 'AR';

export type ScrollFeel = 'Short clips, fast' | 'Longer lessons, calm' | 'A mix of both';

/** Everything the user told us about themselves in onboarding and Profile. */
export type UserProfile = {
  name: string;
  ageRange: string;
  /** Free typed city (city level only, never GPS). Empty until the user types it. */
  city: string;
  /** Languages the user wants content in, by English name. At least one once onboarding is done. */
  languages: string[];
  areas: LifeArea[];
  region: Region;
  /** What would make the first goal a win in 2027. */
  win: string;
  why: string;
  /** Show nearby schools and local events. */
  localCards: boolean;
  selfieShots: number;
  selfieConsent: boolean;
  futureYouOn: boolean;
  futureYouReady: boolean;
  feel: ScrollFeel;
  moreOf: string[];
  tastes: string[];
  avoid: string[];
  /** Daily nudge, HH:MM. */
  remTime: string;
  /** Days before the trial ends to send the reminder. */
  remDays: number;
  notif: boolean;
};

export const MIN_AREAS = 3;
export const MAX_AREAS = 6;
export const DEFAULT_LANGUAGE = 'English';

export function defaultProfile(): UserProfile {
  return {
    name: 'Emi',
    ageRange: '25 to 34',
    city: '',
    languages: [DEFAULT_LANGUAGE],
    areas: ['Hobbies', 'Travel', 'Health'],
    region: 'US',
    win: 'Dance a full tanda at a milonga',
    why: 'I want to feel at home in my own city',
    localCards: true,
    selfieShots: 0,
    selfieConsent: false,
    futureYouOn: true,
    futureYouReady: false,
    feel: 'A mix of both',
    moreOf: ['Local classes', 'Beginner lessons'],
    tastes: ['Short clips', 'Lessons', 'Local places', 'Events'],
    avoid: ['Diet culture'],
    remTime: '21:00',
    remDays: 2,
    notif: true,
  };
}

/** Adds the value if it is missing, removes it if it is there. */
export function toggleIn<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

/** The first language picked, for places that want exactly one. */
export function primaryLanguage(profile: Pick<UserProfile, 'languages'>): string {
  return profile.languages[0] ?? DEFAULT_LANGUAGE;
}

export function toggleLanguage(profile: UserProfile, language: string): UserProfile {
  return { ...profile, languages: toggleIn(profile.languages, language) };
}

/** Life areas toggle on and off, but never past MAX_AREAS. */
export function toggleArea(profile: UserProfile, area: LifeArea): UserProfile {
  if (!profile.areas.includes(area) && profile.areas.length >= MAX_AREAS) return profile;
  return { ...profile, areas: toggleIn(profile.areas, area) };
}

export function aboutStepHint(profile: Pick<UserProfile, 'city' | 'languages'>): string | null {
  if (!profile.city.trim()) return 'Type your city to continue';
  if (profile.languages.length < 1) return 'Pick at least one language';
  return null;
}
