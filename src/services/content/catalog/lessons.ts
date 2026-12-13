/**
 * The mock lesson catalog: what the YouTube adapter returns when there is no
 * API key (and when a live request fails). Titles only, no real videos: the
 * creators are demo handles.
 */
import type { GoalArea } from '@/src/domain';

import type { CatalogKey } from '../types';

export type LessonRow = [title: string, minutes: number];

export type LessonCatalog = {
  /** Demo creator handles. The first one is the goal's main teacher. */
  creators: string[];
  lessons: LessonRow[];
};

export const LESSON_CATALOG: Record<CatalogKey, LessonCatalog> = {
  tango: {
    creators: ['@tango.with.lu', '@abrazo.demo', '@milonga.notes'],
    lessons: [
      ['Tango basics: the walk', 9],
      ['The embrace, step by step', 7],
      ['Ochos for beginners', 8],
      ['Walking on the beat', 6],
      ['Your first giro', 10],
      ['Musicality: hearing the phrase', 8],
      ['The cross, made simple', 7],
      ['Floorcraft for your first milonga', 9],
      ['Posture that feels natural', 5],
      ['Leading and following with the chest', 11],
      ['Pauses: doing less, dancing more', 6],
      ['A 10 minute solo practice at home', 10],
      ['Vals and milonga: hearing the difference', 8],
      ['The cabeceo, explained kindly', 4],
    ],
  },
  paris: {
    creators: ['@paris.slow', '@rive.gauche.demo', '@carnet.de.voyage'],
    lessons: [
      ['Paris in 3 days on a budget', 12],
      ['How to ride the Metro', 6],
      ['Montmartre at sunrise', 8],
      ['Museum pass: is it worth it?', 7],
      ['A slow morning in Le Marais', 9],
      ['Day trip to Versailles', 11],
      ['Picking a neighborhood to stay in', 8],
      ['The Louvre in two calm hours', 10],
      ['Bakeries: what to order and how', 5],
      ['A walk along the Seine, bridge by bridge', 9],
      ['Paris on a rainy day', 7],
      ['Booking the Eiffel Tower step by step', 6],
      ['Packing light for a week in Paris', 8],
    ],
  },
  french: {
    creators: ['@french.with.demo', '@bonjour.daily', '@cafe.francais.demo'],
    lessons: [
      ['5 phrases you will use at a Paris café', 5],
      ['French numbers in 4 minutes', 4],
      ['Ordering food in French', 7],
      ['Greetings that open doors', 5],
      ['The sounds of French r and u', 8],
      ['Asking for directions', 6],
      ['Tu or vous: a friendly guide', 6],
      ['Your first 50 words', 10],
      ['Listening practice: a slow café chat', 9],
      ['Days, months and making plans', 7],
      ['Être and avoir, the two verbs you need', 8],
      ['A 5 minute shadowing session', 5],
      ['Reading a French menu', 6],
    ],
  },
  run: {
    creators: ['@run.coach.demo', '@easy.miles', '@parque.runners'],
    lessons: [
      ['The 10 minute run that fixes your pace', 10],
      ['Couch to 5k, week 1', 8],
      ['Breathing on easy runs', 6],
      ['A warm up you will actually do', 5],
      ['Run-walk your way to 5k', 9],
      ['How to pace your first 10k', 11],
      ['Cadence: small steps, light feet', 7],
      ['Three strength moves for runners', 8],
      ['What to eat before a morning run', 6],
      ['Your first long run, made gentle', 10],
      ['Stretching after a run', 6],
      ['Race day: a calm checklist', 7],
      ['Picking shoes that fit your feet', 8],
    ],
  },
  calm: {
    creators: ['@still.mornings', '@breathe.demo', '@quiet.cup'],
    lessons: [
      ['A 5 minute morning breath', 5],
      ['Box breathing, explained', 4],
      ['Sitting still for beginners', 8],
      ['A body scan in 6 minutes', 6],
      ['What to do when the mind wanders', 7],
      ['Evening wind down', 9],
      ['Counting breaths from one to ten', 5],
      ['A walking meditation for busy days', 8],
      ['Loving kindness, a gentle start', 10],
      ['Setting up a corner to sit', 4],
      ['Three breaths before you open your phone', 3],
      ['Noting: naming what you notice', 7],
    ],
  },
  hike: {
    creators: ['@andes.trails', '@sendero.demo', '@cordillera.walks'],
    lessons: [
      ['Day hikes near Mendoza', 11],
      ['Packing for altitude', 8],
      ['Acclimatize like a guide', 9],
      ['Reading a trail map', 7],
      ['Boots, socks and happy feet', 6],
      ['Horcones valley, step by step', 12],
      ['Pacing uphill: the rest step', 5],
      ['Sun, wind and layers in the Andes', 7],
      ['Trekking poles: how and why', 6],
      ['Snacks and water for a full day', 5],
      ['Leave no trace, in practice', 6],
      ['Training walks you can do in the city', 9],
    ],
  },
  pottery: {
    creators: ['@clay.studio.demo', '@barro.lento', '@wheel.notes'],
    lessons: [
      ['Centering clay, slowly', 9],
      ['Your first bowl', 11],
      ['Glazes without fear', 8],
      ['Pulling up the walls', 10],
      ['Trimming a foot', 7],
      ['Handbuilding a mug', 12],
      ['Wedging clay: the ram head method', 5],
      ['Pinch pots, the oldest way', 8],
      ['Attaching a handle that stays', 7],
      ['Coil building a small vase', 11],
      ['Reading the stages: wet to bone dry', 6],
      ['Simple surface patterns with slip', 8],
    ],
  },
  cook: {
    creators: ['@cocina.facil', '@weeknight.demo', '@mesa.chica'],
    lessons: [
      ['Weeknight empanadas', 12],
      ['Knife skills in 6 minutes', 6],
      ['One pan dinners', 9],
      ['A tomato sauce to memorize', 8],
      ['Roasting vegetables right', 7],
      ['Sunday batch cooking', 11],
      ['Rice that comes out fluffy', 5],
      ['Eggs, five gentle ways', 8],
      ['Building a salad that is a meal', 6],
      ['A soup from what is in the fridge', 9],
      ['Seasoning: salt, acid, heat', 7],
      ['Bread without kneading', 10],
      ['Stocking a small pantry', 6],
    ],
  },
  read: {
    creators: ['@shelf.notes', '@slow.pages', '@libros.demo'],
    lessons: [
      ['How to read 2 books a month', 8],
      ['Build a reading habit at night', 6],
      ['Notes that stick', 7],
      ['Choosing your next book', 5],
      ['Reading in 15 minute pockets', 6],
      ['A simple reading journal', 7],
      ['Audiobooks: making the commute count', 5],
      ['Starting a two person book club', 8],
      ['Getting the most from your library card', 6],
      ['Short books that open big doors', 9],
      ['Reading in a second language', 8],
      ['A shelf you can see from the couch', 4],
    ],
  },
  bando: {
    creators: ['@fuelle.demo', '@bandoneon.lento', '@tango.keys.demo'],
    lessons: [
      ['Bandoneon: the first notes', 8],
      ['Why the bandoneon sounds like tango', 6],
      ['Breathing the bellows', 7],
      ['Your first scale, opening', 9],
      ['Left hand, three chords', 10],
      ['Playing a slow vals', 11],
      ['Holding the instrument comfortably', 5],
      ['Opening and closing: two keyboards in one', 8],
      ['A first melody: the opening of a classic', 9],
      ['Marcato: the heartbeat of tango', 7],
      ['Listening guide: Troilo for beginners', 8],
      ['Ten quiet minutes of daily practice', 10],
    ],
  },
};

/**
 * For any other goal: lessons named after the goal, plus a few for its area.
 * `{goal}` is the goal's name ("Dance salsa"), `{short}` its label ("Salsa").
 */
export const GENERIC_LESSONS: LessonRow[] = [
  ['{goal}: where to start', 8],
  ['Your first week: {goal}', 9],
  ['{short} for beginners, lesson one', 7],
  ['A 10 minute practice: {short}', 10],
  ['Three small wins toward your goal: {goal}', 6],
  ['{goal}: a simple routine that sticks', 8],
  ['What to know before you begin: {short}', 5],
  ['{short}: the basics, explained kindly', 9],
];

export const AREA_LESSONS: Record<GoalArea, LessonRow[]> = {
  fitness: [['A warm up for any workout', 5], ['Building a routine three days a week', 8], ['Rest days and why they help', 6], ['Tracking progress the gentle way', 7]],
  sports: [['Fundamentals first: stance and balance', 7], ['A beginner drill you can do alone', 8], ['Finding a team or a partner', 5], ['Watching the pros to learn faster', 9]],
  health: [['A small habit to start this week', 6], ['Sleep, the quiet helper', 7], ['Making a habit easy to repeat', 8], ['Checking in with yourself each Sunday', 5]],
  dance: [['Finding the beat in any song', 6], ['Posture and balance for dancers', 7], ['Your first class: what to expect', 5], ['Practicing at home in a small space', 8]],
  music: [['Ten minutes of daily practice', 10], ['Reading rhythm, the easy way', 7], ['Tuning up and warming up', 5], ['Playing along with a slow track', 8]],
  languages: [['Your first 20 words', 7], ['Shadowing: speak along with a native', 6], ['A 5 minute daily review', 5], ['Listening practice at slow speed', 9]],
  cooking: [['Knife skills in 6 minutes', 6], ['Reading a recipe before you start', 5], ['Prep first, then cook', 7], ['Tasting and adjusting as you go', 6]],
  travel: [['Planning a trip in one evening', 9], ['Packing light, step by step', 7], ['Getting around like a local', 8], ['A simple budget for your trip', 6]],
  outdoors: [['Gear basics for your first outing', 8], ['Reading the weather before you go', 6], ['Leave no trace, in practice', 6], ['A short outing close to home', 7]],
  career: [['One page plan for your next step', 8], ['Asking for feedback that helps', 6], ['A weekly review in 15 minutes', 7], ['Telling your story in two minutes', 5]],
  money: [['A simple budget you will keep', 8], ['Where the money goes: a one week look', 6], ['Setting up one automatic saving', 5], ['A calm money check-in each month', 7]],
  creativity: [['A 15 minute creative warm up', 8], ['Making space to create at home', 6], ['Finishing small projects', 7], ['Learning from work you admire', 9]],
  mindfulness: [['Three slow breaths to begin', 3], ['A quiet five minutes each morning', 5], ['Noticing without judging', 7], ['An evening wind down', 8]],
  relationships: [['Listening so people feel heard', 7], ['A weekly ritual for two', 6], ['Saying thanks out loud', 4], ['Planning time together', 8]],
  community: [['Finding a group near you', 6], ['Your first hour as a volunteer', 7], ['Small ways to help on your street', 5], ['Bringing a friend along', 6]],
  learning: [['Study in 25 minute blocks', 6], ['Notes you will read again', 7], ['Teaching it to learn it', 5], ['A weekly review that sticks', 8]],
  home: [['One corner at a time', 6], ['A 10 minute evening reset', 5], ['Tools worth having at home', 7], ['Planning a small weekend project', 9]],
  style: [['Finding what feels like you', 7], ['A small wardrobe that works', 8], ['Caring for what you own', 6], ['Putting together three outfits', 5]],
  tech: [['Your first tiny project', 9], ['Learning by building, 20 minutes a day', 8], ['Reading documentation without stress', 6], ['Sharing what you made', 5]],
};
