/**
 * Goals. A goal is one node of the curated taxonomy (src/data/taxonomy): a
 * stable slug, an English and a Spanish name, a taxonomy area and keywords in
 * both languages. Pictures and demo content live in the data layer, not here.
 */

/** A stable slug from the taxonomy, e.g. "dance-tango". */
export type GoalId = string;

/** The 12 life areas the user picks from in onboarding. */
export type LifeArea =
  | 'Health'
  | 'Travel'
  | 'Learning'
  | 'Hobbies'
  | 'Mind'
  | 'Career'
  | 'Money'
  | 'Home'
  | 'Love'
  | 'Friends'
  | 'Creativity'
  | 'Giving back';

export const LIFE_AREAS: readonly LifeArea[] = [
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

/** The finer grained areas the taxonomy is organised by. */
export type GoalArea =
  | 'fitness'
  | 'sports'
  | 'health'
  | 'dance'
  | 'music'
  | 'languages'
  | 'cooking'
  | 'travel'
  | 'outdoors'
  | 'career'
  | 'money'
  | 'creativity'
  | 'mindfulness'
  | 'relationships'
  | 'community'
  | 'learning'
  | 'home'
  | 'style'
  | 'tech';

export const GOAL_AREAS: readonly GoalArea[] = [
  'fitness',
  'sports',
  'health',
  'dance',
  'music',
  'languages',
  'cooking',
  'travel',
  'outdoors',
  'career',
  'money',
  'creativity',
  'mindfulness',
  'relationships',
  'community',
  'learning',
  'home',
  'style',
  'tech',
];

/** Which onboarding life area each taxonomy area rolls up to. */
export const AREA_LIFE_AREA: Record<GoalArea, LifeArea> = {
  fitness: 'Health',
  sports: 'Health',
  health: 'Health',
  dance: 'Hobbies',
  music: 'Hobbies',
  languages: 'Learning',
  cooking: 'Home',
  travel: 'Travel',
  outdoors: 'Travel',
  career: 'Career',
  money: 'Money',
  creativity: 'Creativity',
  mindfulness: 'Mind',
  relationships: 'Love',
  community: 'Giving back',
  learning: 'Learning',
  home: 'Home',
  style: 'Creativity',
  tech: 'Career',
};

export type Goal = {
  id: GoalId;
  /** English name, written as the thing to do: "Dance tango". */
  name: string;
  /** Spanish name: "Bailar tango". */
  nameEs: string;
  area: GoalArea;
  /** Lowercase search terms in English and Spanish. May be phrases. */
  keywords: string[];
  /** True when the goal has a local side: classes, clubs, events. */
  local?: boolean;
};

export function lifeAreaOf(goal: Pick<Goal, 'area'>): LifeArea {
  return AREA_LIFE_AREA[goal.area];
}

/** Languages are stored by their English name ("Spanish"), as onboarding shows them. */
export function goalName(goal: Pick<Goal, 'name' | 'nameEs'>, language = 'English'): string {
  return language === 'Spanish' ? goal.nameEs : goal.name;
}

/** "Dance tango" -> "dance-tango". Used to build and to check taxonomy ids. */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
