import type { CardType, FeedCard, GoalId } from '@/src/types';
import { getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';

export const LESSONS: Record<GoalId, string[]> = {
  tango: [
    'Tango basics: the walk',
    'The embrace, step by step',
    'Ochos for beginners',
    'Walking on the beat',
    'Your first giro',
  ],
  paris: ['Paris in 3 days on a budget', 'How to ride the Metro', 'Montmartre at sunrise'],
  french: [
    '5 phrases you will use at a Paris café',
    'French numbers in 4 minutes',
    'Ordering food in French',
  ],
  run: ['The 10 minute run that fixes your pace', 'Couch to 5k, week 1', 'Breathing on easy runs'],
  calm: ['A 5 minute morning breath', 'Box breathing, explained', 'Sitting still for beginners'],
  hike: ['Day hikes near Mendoza', 'Packing for altitude', 'Acclimatize like a guide'],
  pottery: ['Centering clay, slowly', 'Your first bowl', 'Glazes without fear'],
  cook: ['Weeknight empanadas', 'Knife skills in 6 minutes', 'One pan dinners'],
  read: ['How to read 2 books a month', 'Build a reading habit at night', 'Notes that stick'],
  bando: [
    'Bandoneon: the first notes',
    'Why the bandoneon sounds like tango',
    'Breathing the bellows',
  ],
};

export const TIDBITS: Record<GoalId, string[]> = {
  tango: [
    'Tango was born in the port neighborhoods of Buenos Aires and Montevideo. UNESCO has listed it as world heritage since 2009.',
    'A tanda is a set of 3 or 4 songs. You usually dance the whole tanda with one partner.',
  ],
  paris: [
    'The Eiffel Tower was built for the 1889 World\'s Fair and was meant to stand for only 20 years.',
    'Paris has more than 400 parks and gardens.',
  ],
  french: [
    'Saying bonjour when you walk into a shop matters more in France than almost anywhere.',
    'About 300 million people speak French worldwide.',
  ],
  run: [
    'Most beginners run their easy days too fast. Easy should feel like you could chat.',
    'A 10k is 6.2 miles, about 12,500 steps for many runners.',
  ],
  calm: [
    'Even 5 minutes of slow breathing can lower your heart rate.',
    'Morning routines stick better when tied to something you already do, like coffee.',
  ],
  hike: [
    'Aconcagua is the highest peak outside Asia, at 6,961 meters.',
    'Start hikes early: afternoon wind in the Andes picks up fast.',
  ],
  pottery: [
    'Clay needs to be wedged before throwing to remove air bubbles.',
    'Most first bowls are a little lopsided. That is the charm.',
  ],
  cook: [
    'Salting pasta water well is the cheapest upgrade in cooking.',
    'Batch cooking on Sunday saves about 3 weeknight decisions.',
  ],
  read: [
    '20 pages a day adds up to about 24 books a year.',
    'Reading on paper before bed helps many people sleep better than screens.',
  ],
  bando: [
    'The bandoneon came from Germany and found its voice in Buenos Aires.',
    'A bandoneon has different notes when you open and close it.',
  ],
};

export const TIPS: Record<GoalId, string[]> = {
  tango: [
    'Shoes that pivot: suede or leather soles',
    'Embrace: soft arms, connected chest',
    'Walk on the beat before adding steps',
  ],
  paris: [
    'Book the tower online, skip the line',
    'Stay near a Metro line 1 stop',
    'Picnic by the Seine at sunset',
  ],
  french: [
    'Learn 10 café phrases first',
    'Shadow a podcast for 5 minutes',
    'Label things at home in French',
  ],
  run: ['Run slow 3 days a week', 'Add 10% distance per week, not more', 'Sleep is training too'],
  calm: ['Same time, same place', 'Start with 3 minutes', 'Count 4 in, 6 out'],
  hike: ['Water: 3 liters for a day hike', 'Layers, not one big jacket', 'Tell someone your route'],
  pottery: ['Keep your hands wet, not soaked', 'Brace your elbows on your knees', 'Slow wheel for shaping'],
  cook: ['Shop with a 5 meal list', 'Prep onions for 3 days', 'Master one sauce'],
  read: [
    'Keep a book where your phone usually is',
    'Quit books you do not enjoy',
    'Read 10 pages before bed',
  ],
  bando: ['Sit tall, bandoneon on your knee', 'Learn 3 notes per side', 'Play along with slow tangos'],
};

export const CREATORS: Record<GoalId, string> = {
  tango: '@tango.with.lu',
  paris: '@paris.slow',
  french: '@french.with.demo',
  run: '@run.coach.demo',
  calm: '@still.mornings',
  hike: '@andes.trails',
  pottery: '@clay.studio.demo',
  cook: '@cocina.facil',
  read: '@shelf.notes',
  bando: '@fuelle.demo',
};

export const TYPE_LABEL: Record<CardType, string> = {
  lesson: 'Lesson',
  tidbit: 'Tidbit',
  tip: 'Tips',
  school: 'Nearby school',
  event: 'Local event',
  nudge: 'Progress',
  creator: 'Creator',
  recap: 'Recap',
  future: 'You in 2027',
  adjacent: 'Discover',
};

const PATTERN: CardType[] = [
  'lesson',
  'tidbit',
  'school',
  'tip',
  'nudge',
  'lesson',
  'event',
  'creator',
  'future',
  'lesson',
  'recap',
  'adjacent',
];

export function makeCard(i: number, gids: GoalId[]): FeedCard {
  const list = gids.length ? gids : (['tango'] as GoalId[]);
  const round = Math.floor(i / PATTERN.length);
  let type: CardType = PATTERN[i % PATTERN.length];
  let gid = list[(i + round) % list.length];

  if ((type === 'school' || type === 'event') && list.includes('tango')) {
    gid = 'tango';
  } else if (type === 'school' || type === 'event') {
    type = 'lesson';
  }

  const g = getGoal(gid);
  const pick = (arr: string[], k: number) => arr[(k + round) % arr.length];
  const id = `c${i}-${gid}`;
  const part = round > 0 ? ` (part ${round + 1})` : '';

  if (type === 'lesson') {
    const tangoImgs = [Images.tangofeet, Images.stage, Images.studio];
    return {
      id,
      type,
      goal: gid,
      title: pick(LESSONS[gid], i) + part,
      body: 'A short lesson picked for where you are now. Free on YouTube.',
      img: gid === 'tango' ? tangoImgs[(i + round) % 3] : g.img,
      meta: `${CREATORS[gid]} · YouTube · ${4 + ((i * 3) % 9)} min`,
    };
  }
  if (type === 'tidbit') {
    return {
      id,
      type,
      goal: gid,
      title: 'Did you know?',
      body: pick(TIDBITS[gid], i),
      img: g.img,
      meta: 'Tidbit · source linked',
    };
  }
  if (type === 'tip') {
    return {
      id,
      type,
      goal: gid,
      title: '3 beginner tips',
      body: 'Tap through the tips.',
      img: g.img,
      meta: `Summarized from ${CREATORS[gid]}`,
      tips: TIPS[gid],
    };
  }
  if (type === 'school') {
    return {
      id,
      type,
      goal: gid,
      title: 'Beginner class this Thursday, 20:00',
      body: 'Studio Compás (demo), Godoy Cruz, Mendoza. 2.1 km away. First class free.',
      img: Images.studio,
      meta: 'Nearby school · 4.8 rating (demo data)',
    };
  }
  if (type === 'event') {
    return {
      id,
      type,
      goal: gid,
      title: 'Milonga del Viernes',
      body: 'Friday 21:30 with a beginner hour. Ciudad de Mendoza. Entry ARS 6,000 (demo).',
      img: Images.milonga,
      meta: 'Local event · this week',
    };
  }
  if (type === 'nudge') {
    return {
      id,
      type,
      goal: gid,
      title:
        gid === 'tango'
          ? '2 classes away from milestone 1'
          : `One small step for ${g.title.toLowerCase()}`,
      body: "Want to put it in this week's plan?",
      img: g.img,
      meta: 'Your plan',
    };
  }
  if (type === 'creator') {
    return {
      id,
      type,
      goal: gid,
      title: `${CREATORS[gid]}, 3 best beginner clips`,
      body: `A creator we picked for ${g.title.toLowerCase()}. Embeds only, the creator keeps the views.`,
      img: gid === 'tango' ? Images.bandoneon : g.img,
      meta: 'Creator spotlight',
    };
  }
  if (type === 'recap') {
    return {
      id,
      type,
      goal: gid,
      title: 'Your week so far',
      body: `You saved cards for ${list.length} goals and moved closer to ${g.title.toLowerCase()}. Here is something you saved earlier.`,
      img: g.img,
      meta: 'Recap',
    };
  }
  if (type === 'future') {
    return {
      id,
      type,
      goal: gid,
      title: 'You in 2027',
      body: `${g.title}. This is where the scrolling is taking you.`,
      img: g.fy ?? g.img,
      meta: 'Future you',
    };
  }

  const others = list.length > 1 ? list.filter((x) => x !== gid) : (['french', 'paris', 'run'] as GoalId[]);
  const nx = others[(i + round) % others.length];
  const nextGoal = getGoal(nx);
  return {
    id,
    type: 'adjacent',
    goal: gid,
    title: `Next up: ${nextGoal.title}`,
    body: 'More from your goals. Keep going, or mix them all.',
    img: nextGoal.img,
    meta: 'More from your goals',
    next: nx,
  };
}

export function makeCards(count: number, gids: GoalId[]): FeedCard[] {
  return Array.from({ length: count }, (_, i) => makeCard(i, gids));
}
