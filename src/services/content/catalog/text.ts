/** Tidbits and tips: the demo goals' own lines, plus templates that fit any goal. */
import { TIDBITS } from '@/src/data/content';
import { MORE_TIDBITS, TIP_DETAILS } from '@/src/data/feed';
import type { TipDetail } from '@/src/domain';

import type { CatalogKey, GoalInfo } from '../types';

const EXTRA_TIDBITS: Record<CatalogKey, string[]> = {
  tango: [
    'December 11 is National Tango Day in Argentina, the birthday of Carlos Gardel and Julio de Caro.',
    'The bandoneon, the voice of tango, was first built in Germany in the 1800s.',
  ],
  paris: [
    'The Paris Metro opened in 1900, in time for that year\'s World\'s Fair.',
    'The Louvre was a fortress and then a royal palace before it opened as a museum in 1793.',
  ],
  french: [
    'French has two words for you: tu for friends and family, vous for strangers and groups.',
    'Many words ending in -tion are spelled the same in French and English, like nation and information.',
  ],
  run: [
    'Parkrun began in 2004 with 13 runners in a London park. Today it is a free weekly 5k in many countries.',
    'The marathon distance, 42.195 km, became the standard in 1921.',
  ],
  calm: [
    'The word mindfulness is a translation of sati, a word from the Pali language.',
    'The eight week course known as MBSR was created by Jon Kabat-Zinn in 1979.',
  ],
  hike: [
    'The Andes are the longest mountain range on land, about 7,000 km from end to end.',
    'On most trails, people walking uphill have the right of way.',
  ],
  pottery: [
    'Kintsugi is the Japanese craft of mending broken pottery with lacquer and gold.',
    'Leather hard is the stage when clay is firm enough to trim but still damp.',
  ],
  cook: [
    'Mise en place is French for everything in its place: prep first, then cook.',
    'Empanadas in Mendoza are traditionally baked, often in a clay oven.',
  ],
  read: [
    'The Buenos Aires book fair is one of the largest in the Spanish speaking world.',
    'Most public libraries lend e-books and audiobooks too.',
  ],
  bando: [
    'The bandoneon is named after Heinrich Band, a German instrument dealer.',
    'July 11 is Bandoneon Day in Argentina, the birthday of Aníbal Troilo.',
  ],
};

const EXTRA_TIPS: Record<CatalogKey, TipDetail[]> = {
  tango: [
    { title: 'Arrive ten minutes early.', detail: 'Change shoes, say hello, hear a song. You start the class already settled.' },
    { title: 'Listen to one tango a day.', detail: 'Di Sarli or Pugliese on the way to work. Your feet learn while you listen.' },
    { title: 'Practice the walk at home.', detail: 'A hallway and one song are enough. Slow steps, soft knees.' },
  ],
  paris: [
    { title: 'Learn five polite phrases.', detail: 'Bonjour and merci change the whole conversation.' },
    { title: 'Plan one thing per day.', detail: 'One museum or one neighborhood. Leave the rest for wandering.' },
    { title: 'Save a little each week.', detail: 'A small automatic transfer turns the trip into a date on the calendar.' },
  ],
  french: [
    { title: 'Talk to yourself in French.', detail: 'Name what you are doing while you cook. Nobody is grading.' },
    { title: 'Watch a show with French subtitles.', detail: 'Reading and hearing the same words makes them stay.' },
    { title: 'Keep a tiny notebook.', detail: 'Three new words a day, read back on Sunday.' },
  ],
  run: [
    { title: 'Lay out your shoes the night before.', detail: 'The decision is already made when you wake up.' },
    { title: 'Walk breaks are part of the plan.', detail: 'A minute of walking lets you run longer and enjoy it more.' },
    { title: 'Run with someone once a week.', detail: 'A friend or a club makes the easy pace easy to keep.' },
  ],
  calm: [
    { title: 'Sit before you scroll.', detail: 'Two minutes of breathing first. The phone will still be there.' },
    { title: 'Let thoughts pass like cars.', detail: 'Notice them, then come back to the breath. That return is the practice.' },
    { title: 'End with one kind thought.', detail: 'For yourself or someone else. It sets the tone for the day.' },
  ],
  hike: [
    { title: 'Start with a walk you know.', detail: 'A familiar park with a small hill is a fine first training day.' },
    { title: 'Eat a little every hour.', detail: 'Nuts, fruit, a sandwich. Steady energy keeps the day fun.' },
    { title: 'Turn around on time.', detail: 'Pick a turnaround hour before you leave. The mountain will wait for you.' },
  ],
  pottery: [
    { title: 'Start with a pound of clay.', detail: 'A small ball is easier to center and teaches the same things.' },
    { title: 'Keep a sponge on a stick.', detail: 'It lifts water from the bottom of a pot without touching the walls.' },
    { title: 'Sign and date every piece.', detail: 'In a year you will love seeing how far you have come.' },
  ],
  cook: [
    { title: 'Read the recipe twice.', detail: 'Once to decide, once before you start. No surprises halfway through.' },
    { title: 'Taste as you go.', detail: 'A pinch of salt or a squeeze of lemon at the end makes it yours.' },
    { title: 'Clean while it simmers.', detail: 'Five minutes now means you sit down to a calm kitchen.' },
  ],
  read: [
    { title: 'Carry a book everywhere.', detail: 'Waiting rooms and bus rides add up to chapters.' },
    { title: 'Read the first ten pages.', detail: 'Ten pages tell you if this is your book right now.' },
    { title: 'Tell a friend what you are reading.', detail: 'Saying it out loud makes you want to finish and report back.' },
  ],
  bando: [
    { title: 'Warm up with long notes.', detail: 'One note, opening slowly, then closing. Listen to the bellows breathe.' },
    { title: 'Practice hands apart first.', detail: 'Right hand alone, then left. Together comes easier after.' },
    { title: 'Record one minute a week.', detail: 'Listening back shows progress you cannot hear while playing.' },
  ],
};

/** `{goal}` is the goal's name, `{short}` its short label. Encouragement, not trivia. */
const GENERIC_TIDBITS = [
  'Fifteen minutes a day adds up to more than 90 hours in a year. That is plenty of time for a goal like yours: {goal}.',
  'Beginners improve fastest in the first weeks. Every session on {short} right now counts double.',
  'A goal tied to something you already do, like morning coffee, is easier to keep. Pick your anchor for {short}.',
  'Telling one friend about your goal makes it feel real. Who would love to hear about yours: {goal}?',
  'Short and often beats long and rare. Ten minutes of {short} today is a real step.',
  'The second session is easier than the first, and the third is easier again. {short} gets friendlier each time.',
  'Writing down one small win after each session helps the habit stay. What was today\'s win for {short}?',
  'Showing up is the skill underneath every other skill. You are already practicing it for your goal: {goal}.',
];

const GENERIC_TIPS: TipDetail[] = [
  { title: 'Pick a small first step.', detail: 'Something you can do in ten minutes today for your goal: {goal}.' },
  { title: 'Same time, same place.', detail: 'A fixed slot in the week makes {short} part of your routine.' },
  { title: 'Find one good teacher.', detail: 'A class, a channel or a friend who is a step ahead with {short}.' },
  { title: 'Keep what you need in sight.', detail: 'Leave your {short} things where you will see them every day.' },
  { title: 'Write down one win.', detail: 'A line in your notes after each session. Progress you can read back.' },
  { title: 'Bring a friend along.', detail: 'Goals shared are goals kept. Invite someone to try {short} with you.' },
  { title: 'Make it a little easier.', detail: 'If a session feels big, halve it. Small and done is the win.' },
  { title: 'Celebrate the first month.', detail: 'Mark the date now. Four weeks of {short} deserves a treat.' },
  { title: 'Review on Sundays.', detail: 'Two minutes to look back and choose next week\'s step toward: {goal}.' },
];

export function fill(text: string, goal: GoalInfo): string {
  return text.replace(/\{goal\}/g, goal.name).replace(/\{short\}/g, goal.short.toLowerCase());
}

export function tidbitsFor(goal: GoalInfo): { text: string; curated: boolean }[] {
  const k = goal.catalog;
  if (k) return [...TIDBITS[k], ...MORE_TIDBITS[k], ...EXTRA_TIDBITS[k]].map((text) => ({ text, curated: true }));
  return GENERIC_TIDBITS.map((t) => ({ text: fill(t, goal), curated: false }));
}

export function tipsFor(goal: GoalInfo): TipDetail[] {
  const k = goal.catalog;
  if (k) return [...TIP_DETAILS[k], ...EXTRA_TIPS[k]];
  return GENERIC_TIPS.map((t) => ({ title: t.title, detail: fill(t.detail, goal) }));
}
