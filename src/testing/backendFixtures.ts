/** States for the backend tests: a board that has been used, with something in every synced field. */
import { defaults, type Persisted } from '@/src/state/schema';
import type { BoardItem, GoalId } from '@/src/types';

export function tile(goalId: GoalId, kind: BoardItem['kind'] = 'photo', createdAt = 1_765_630_000_000): BoardItem {
  return { id: `b-${goalId}-${createdAt}`, goalId, kind, label: goalId, image: 0, createdAt };
}

export function sampleState(): Persisted {
  return {
    ...defaults,
    phase: 'app',
    onboardingStep: 'trial',
    name: 'Ana',
    ageRange: '35 to 44',
    city: 'Mendoza',
    languages: ['Spanish', 'English'],
    areas: ['Travel', 'Mind'],
    goalIds: ['tango', 'paris', 'run'],
    board: [tile('tango', 'link', 1_765_630_000_000), tile('paris', 'photo', 1_765_630_001_000), tile('run', 'voice', 1_765_630_002_000)],
    win: 'Run 10 km without stopping',
    why: 'To have energy for my kids',
    localCards: false,
    selfieShots: 3,
    selfieConsent: true,
    futureYouOn: false,
    futureYouReady: true,
    futureYouGoals: ['tango', 'paris', 'run'],
    feel: 'Longer lessons, calm',
    moreOf: ['Events'],
    tastes: ['Lessons', 'Local places'],
    avoid: [],
    remTime: '08:00',
    remDays: 5,
    notif: false,
    region: 'AR',
    selectedPlan: 'monthly',
    subscription: { status: 'none' },
    planItems: [
      { id: 'p0', title: 'Book a beginner class, Thu 20:00', goal: 'tango', done: true },
      { id: 'lesson:run:3', title: 'Watch: your first 5 km', goal: 'run', done: false },
    ],
    saved: [
      { id: 'tidbit:paris:9', title: 'The Louvre is free on first Fridays', goal: 'paris', img: 12, type: 'tidbit' },
      { id: 'lesson:tango:1', title: 'The basic step', goal: 'tango', img: 4, type: 'lesson' },
    ],
    didIt: { 'nudge:run:1': true },
    less: { 'event:tango:4': true, 'tip:paris:2': true },
  };
}
