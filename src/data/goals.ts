import type { Goal, GoalId, LifeArea } from '@/src/types';
import { Images } from '@/src/data/images';

export const LIFE_AREAS: LifeArea[] = [
  'Health',
  'Travel',
  'Learning',
  'Hobbies',
  'Mind',
  'Career',
  'Money',
  'Home',
  'Love',
  'Friends',
  'Creativity',
  'Giving back',
];

export const GOALS: Goal[] = [
  {
    id: 'tango',
    title: 'Dance tango',
    img: Images.tangofeet,
    fy: Images.fy_tango,
    area: 'Hobbies',
    local: true,
  },
  {
    id: 'paris',
    title: 'Visit Paris',
    img: Images.eiffel,
    fy: Images.fy_paris,
    area: 'Travel',
  },
  {
    id: 'french',
    title: 'Learn French',
    img: Images.il_language,
    area: 'Learning',
  },
  {
    id: 'run',
    title: 'Run a 10k',
    img: Images.trail,
    fy: Images.fy_run,
    area: 'Health',
  },
  {
    id: 'calm',
    title: 'Meditate every morning',
    img: Images.zen,
    area: 'Mind',
  },
  {
    id: 'hike',
    title: 'Hike near Aconcagua',
    img: Images.mountains,
    fy: Images.fy_mountains,
    area: 'Travel',
  },
  {
    id: 'pottery',
    title: 'Take a pottery class',
    img: Images.il_pottery,
    area: 'Hobbies',
    local: true,
  },
  {
    id: 'cook',
    title: 'Cook more at home',
    img: Images.cooking,
    area: 'Home',
  },
  {
    id: 'read',
    title: 'Read 24 books',
    img: Images.books,
    area: 'Learning',
  },
  {
    id: 'bando',
    title: 'Learn bandoneon basics',
    img: Images.bandoneon,
    area: 'Hobbies',
  },
];

export function getGoal(id: GoalId | string): Goal {
  return GOALS.find((g) => g.id === id) ?? GOALS[0];
}

export const TANGO_MILESTONES: [string, string][] = [
  ['Jan', 'Take your first class'],
  ['Mar', '8 classes, the basic 8 feels easy'],
  ['Jun', 'Go to your first milonga'],
  ['Oct', 'Dance a full tanda'],
];

export function genericMilestones(title: string): [string, string][] {
  return [
    ['Jan', `Pick a first small step for ${title.toLowerCase()}`],
    ['Apr', 'Do it 10 times'],
    ['Aug', 'Share it with a friend'],
    ['Dec', `${title}, done`],
  ];
}

export const PHOTO_CREDITS =
  'Photos via Openverse, CC BY unless noted: tango feet, stage and bandoneon by blmurch; milonga by Wonderlane; studio by minkymonkeymoo; Eiffel Tower by www.alfieianni.com; café by Pat Guiney; zen garden by aperte; trail by Nicholas_T; Andes by In Memoriam: PhillipC; cooking by Epicantus; books by Aaron Burden (CC0). Faces and drawings are illustrated placeholders.';

/**
 * Taxonomy goals that have demo art and content today, and the demo id each maps to.
 * Only the same activity maps (any running goal to the running demo goal). A goal
 * with no close relative here stays unmapped, so it is never shown as something else.
 */
export const TAXONOMY_TO_DEMO: Record<string, GoalId> = {
  'dance-tango': 'tango',
  'go-to-a-milonga': 'tango',
  'visit-paris': 'paris',
  'learn-french': 'french',
  'run-10k': 'run',
  'run-5k': 'run',
  'run-half-marathon': 'run',
  'run-marathon': 'run',
  'trail-running': 'run',
  'meditate-every-morning': 'calm',
  'breathing-exercises': 'calm',
  'hike-aconcagua': 'hike',
  'go-hiking': 'hike',
  'multi-day-trek': 'hike',
  'pottery-class': 'pottery',
  'cook-at-home': 'cook',
  'cook-italian': 'cook',
  'cook-french': 'cook',
  'cook-asian': 'cook',
  'cook-mexican': 'cook',
  'cook-vegetarian': 'cook',
  'make-fresh-pasta': 'cook',
  'meal-prep': 'cook',
  'knife-skills': 'cook',
  'take-a-cooking-class': 'cook',
  'read-24-books': 'read',
  'read-the-classics': 'read',
  'join-a-book-club': 'read',
  'learn-bandoneon': 'bando',
};

/** Demo goals for a ranked list of taxonomy ids, best first, without repeats. */
export function demoGoalsFor(taxonomyIds: string[]): GoalId[] {
  const out: GoalId[] = [];
  for (const id of taxonomyIds) {
    const demo = TAXONOMY_TO_DEMO[id];
    if (demo && !out.includes(demo)) out.push(demo);
  }
  return out;
}
