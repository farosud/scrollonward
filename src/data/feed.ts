/**
 * Rich mock data for the endless feed and Explore.
 *
 * Everything here is deterministic: card `i` for a given goal list is always
 * the same card with the same id, so saves and plan items keep pointing at the
 * right thing. The feed never ends: after a goal's pool has been seen once it
 * is cycled again, reframed, with fresh ids.
 */
import { CREATORS, LESSONS, TIDBITS, TIPS } from '@/src/data/content';
import { getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import type { Place } from '@/src/domain';
import type { CardType, FeedCard, GoalId } from '@/src/types';

export type TipDetail = { title: string; detail: string };

export type { Place };

export type LocalEvent = {
  title: string;
  /** Short weekday for the date tile, e.g. FRI. */
  day: string;
  time: string;
  when: string;
  where: string;
  note: string;
  price: string;
  planTitle: string;
  remind: string;
};

export type Clip = { title: string; img: number; minutes: number };

export type FeedItem = FeedCard & {
  index: number;
  /** Small uppercase label, e.g. TANGO LESSON. */
  kicker: string;
  /** What the card becomes when it is added to the weekly plan. */
  planTitle: string;
  /** Three short lines for the detail view. */
  takeaways: string[];
  creator?: string;
  minutes?: number;
  course?: string;
  source?: string;
  tipDetails?: TipDetail[];
  place?: Place;
  event?: LocalEvent;
  progress?: { done: number; total: number; milestone: string };
  clips?: Clip[];
  /** Set by the content engine: the goal's own name (it may not be a demo goal). */
  goalName?: string;
  /** The goal as the app passed it to the engine. */
  goalRef?: string;
  /** Set by the content engine on a card that has been shown before and is coming back. */
  revisit?: boolean;
  /** Where the content lives (a video or a map link), when it has a home. */
  url?: string;
  /** A remote picture from a live source. Bundled art in `img` is always set too. */
  thumb?: string;
};

export const DEFAULT_GOALS: GoalId[] = ['tango', 'paris', 'run'];

export const GOAL_SHORT: Record<GoalId, string> = {
  tango: 'Tango',
  paris: 'Paris',
  french: 'French',
  run: 'Running',
  calm: 'Calm',
  hike: 'Hiking',
  pottery: 'Pottery',
  cook: 'Cooking',
  read: 'Reading',
  bando: 'Bandoneon',
};

/** A soft accent per goal, used for tints and dots. */
export const GOAL_TINT: Record<GoalId, string> = {
  tango: '#e0524d',
  paris: '#8f7bd6',
  french: '#3f7de0',
  run: '#f08a4b',
  calm: '#7fa9a3',
  hike: '#6f9a5b',
  pottery: '#d98a5f',
  cook: '#e0a83a',
  read: '#c98b6b',
  bando: '#b0688f',
};

export const GOAL_IMAGES: Record<GoalId, number[]> = {
  tango: [Images.tangofeet, Images.stage, Images.studio, Images.milonga],
  paris: [Images.eiffel, Images.cafe],
  french: [Images.il_language, Images.cafe],
  run: [Images.trail],
  calm: [Images.zen],
  hike: [Images.mountains, Images.trail],
  pottery: [Images.il_pottery],
  cook: [Images.cooking],
  read: [Images.books],
  bando: [Images.bandoneon, Images.stage],
};

const MORE_LESSONS: Record<GoalId, string[]> = {
  tango: ['Musicality: hearing the phrase', 'The cross, made simple', 'Floorcraft for your first milonga'],
  paris: ['Museum pass: is it worth it?', 'A slow morning in Le Marais', 'Day trip to Versailles'],
  french: ['Greetings that open doors', 'The sounds of French r and u', 'Asking for directions'],
  run: ['A warm up you will actually do', 'Run-walk your way to 5k', 'How to pace your first 10k'],
  calm: ['A body scan in 6 minutes', 'What to do when the mind wanders', 'Evening wind down'],
  hike: ['Reading a trail map', 'Boots, socks and happy feet', 'Horcones valley, step by step'],
  pottery: ['Pulling up the walls', 'Trimming a foot', 'Handbuilding a mug'],
  cook: ['A tomato sauce to memorize', 'Roasting vegetables right', 'Sunday batch cooking'],
  read: ['Choosing your next book', 'Reading in 15 minute pockets', 'A simple reading journal'],
  bando: ['Your first scale, opening', 'Left hand, three chords', 'Playing a slow vals'],
};

export const MORE_TIDBITS: Record<GoalId, string[]> = {
  tango: [
    'The cabeceo is an invitation by eye contact and a small nod across the room. It lets anyone say yes or no quietly.',
    'Between tandas a short non tango song plays. It is called the cortina, and it is your cue to change partners or rest.',
  ],
  paris: [
    'Paris is split into 20 arrondissements that spiral out clockwise from the center, like a snail shell.',
    'The Louvre is the most visited museum in the world. Wednesday and Friday evenings are calmer.',
  ],
  french: [
    'Nearly a third of English words have French roots, so you already know more than you think.',
    'In French, the last consonant of a word is often silent. Paris sounds like "Pa-ree".',
  ],
  run: [
    'Many training plans keep about 80 percent of running easy. Easy days are where the base is built.',
    'Your first kilometer usually feels the hardest. It gets smoother once you are warm.',
  ],
  calm: [
    'Breathing out for longer than you breathe in nudges the body toward rest.',
    'Box breathing is four counts in, hold four, out four, hold four.',
  ],
  hike: [
    'Above 2,500 meters, going up slowly is the simplest way to feel good.',
    'The entrance to Aconcagua Provincial Park is about three hours by road from Mendoza city.',
  ],
  pottery: [
    'Clay shrinks roughly 10 percent as it dries and fires, so pots start bigger than they end.',
    'Pots are usually fired twice: a bisque firing first, then a glaze firing.',
  ],
  cook: [
    'A sharp knife is safer than a dull one, because it slips less.',
    'Letting meat rest after cooking keeps it juicier.',
  ],
  read: [
    'Audiobooks count. Listening builds the same story habit.',
    'A book you love beats a book you should read, every time.',
  ],
  bando: [
    'Astor Piazzolla carried the bandoneon from dance halls to concert stages.',
    'A standard tango bandoneon has 71 buttons, and none of them are labeled.',
  ],
};

export const TIP_DETAILS: Record<GoalId, TipDetail[]> = {
  tango: [
    { title: 'Wear shoes that can pivot.', detail: 'Leather or suede soles turn on the floor. Sneakers grip and fight you.' },
    { title: 'Soft arms, connected chest.', detail: 'The embrace is a hug that listens. Relax the shoulders and breathe.' },
    { title: 'Walk on the beat first.', detail: 'A clean walk with the music is already tango. Steps come later.' },
  ],
  paris: [
    { title: 'Book the tower online.', detail: 'A timed ticket skips the longest line. Sunset slots go first.' },
    { title: 'Stay near Metro line 1.', detail: 'It crosses the city past the Louvre, the Marais and the Champs-Élysées.' },
    { title: 'Picnic by the Seine.', detail: 'A baguette, cheese and the river at sunset. The best table in town.' },
  ],
  french: [
    { title: 'Learn 10 café phrases first.', detail: 'Bonjour, un café, s\'il vous plaît, l\'addition. You can use them on day one.' },
    { title: 'Shadow a podcast for 5 minutes.', detail: 'Repeat right after the speaker. Rhythm first, meaning second.' },
    { title: 'Label things at home.', detail: 'La porte, la fenêtre, le frigo. You will read them fifty times a day.' },
  ],
  run: [
    { title: 'Run slow, three days a week.', detail: 'Slow enough to chat. That is the pace that builds your engine.' },
    { title: 'Add 10 percent a week.', detail: 'Small jumps keep legs happy and the habit alive.' },
    { title: 'Sleep is training too.', detail: 'Your body gets fitter while you rest, not while you run.' },
  ],
  calm: [
    { title: 'Same time, same place.', detail: 'A chair and a cue, like your morning coffee, make it automatic.' },
    { title: 'Start with 3 minutes.', detail: 'Short and daily beats long and rare.' },
    { title: 'Count 4 in, 6 out.', detail: 'A longer breath out tells your body it is safe to slow down.' },
  ],
  hike: [
    { title: 'Carry 3 liters of water.', detail: 'Dry mountain air takes more than you notice. Sip often.' },
    { title: 'Layers, not one big jacket.', detail: 'Add and remove as the sun and wind change.' },
    { title: 'Tell someone your route.', detail: 'A quick message with your plan and return time. Easy and kind.' },
  ],
  pottery: [
    { title: 'Hands wet, not soaked.', detail: 'Enough water to glide. Too much and the clay gets tired.' },
    { title: 'Brace your elbows.', detail: 'Elbows on your knees make steady hands, and steady hands center clay.' },
    { title: 'Slow the wheel to shape.', detail: 'Fast to center, slow to pull. Let the wheel do the work.' },
  ],
  cook: [
    { title: 'Shop with a 5 meal list.', detail: 'Five dinners decided means five evenings without the "what now".' },
    { title: 'Prep onions for 3 days.', detail: 'Chop once, cook three times. Keep them in a jar in the fridge.' },
    { title: 'Master one sauce.', detail: 'One good tomato sauce turns into pasta, eggs, beans and more.' },
  ],
  read: [
    { title: 'Book where your phone was.', detail: 'Put it on the pillow or by the couch. You will pick up what is near.' },
    { title: 'Quit books you do not enjoy.', detail: 'Stopping one makes room for the one you cannot put down.' },
    { title: 'Ten pages before bed.', detail: 'Small, daily, and it helps you wind down.' },
  ],
  bando: [
    { title: 'Sit tall, bandoneon on your knee.', detail: 'Let the knee carry the weight so your hands stay free.' },
    { title: 'Learn 3 notes per side.', detail: 'Three on the right, three on the left. That is already a melody.' },
    { title: 'Play along with slow tangos.', detail: 'Di Sarli is patient. Let him keep time for you.' },
  ],
};

export const PLACES: Record<GoalId, Place> = {
  tango: {
    name: 'Studio Compás',
    what: 'Beginner class',
    when: 'Thursday 20:00',
    where: 'Godoy Cruz, Mendoza',
    km: 2.1,
    rating: 4.8,
    perk: 'First class free',
    planTitle: 'Take the Thursday beginner class',
  },
  paris: {
    name: 'Librería Viajera',
    what: 'Paris trip planning evening',
    when: 'Tuesday 19:30',
    where: 'Ciudad de Mendoza',
    km: 2.2,
    rating: 4.6,
    perk: 'Free maps and coffee',
    planTitle: 'Go to the Paris planning evening, Tue 19:30',
  },
  french: {
    name: 'Café Français',
    what: 'Beginner conversation table',
    when: 'Wednesday 18:30',
    where: 'Ciudad de Mendoza',
    km: 1.8,
    rating: 4.6,
    perk: 'First visit free',
    planTitle: 'Join the French conversation table, Wed 18:30',
  },
  run: {
    name: 'Parque Run Club',
    what: 'Easy 5k group run',
    when: 'Tuesday 19:00',
    where: 'Parque General San Martín',
    km: 1.2,
    rating: 4.7,
    perk: 'Free, all paces welcome',
    planTitle: 'Run with the park group, Tue 19:00',
  },
  calm: {
    name: 'Sala Quieta',
    what: 'Guided morning sit',
    when: 'Monday 7:30',
    where: 'Quinta Sección, Mendoza',
    km: 0.9,
    rating: 4.9,
    perk: 'Pay what you like',
    planTitle: 'Join the Monday morning sit, 7:30',
  },
  hike: {
    name: 'Andes Trail Collective',
    what: 'Beginner day hike',
    when: 'Sunday 8:00',
    where: 'Meets at Plaza Independencia',
    km: 2.6,
    rating: 4.8,
    perk: 'Small guided group',
    planTitle: 'Join the Sunday beginner hike, 8:00',
  },
  pottery: {
    name: 'Taller Barro Lento',
    what: 'Intro to the wheel',
    when: 'Saturday 10:30',
    where: 'Chacras de Coria',
    km: 3.4,
    rating: 4.9,
    perk: 'Clay and tools included',
    planTitle: 'Take the Saturday wheel class, 10:30',
  },
  cook: {
    name: 'Cocina Abierta',
    what: 'Empanada workshop',
    when: 'Thursday 19:30',
    where: 'Ciudad de Mendoza',
    km: 2.9,
    rating: 4.7,
    perk: 'Ingredients included',
    planTitle: 'Go to the empanada workshop, Thu 19:30',
  },
  read: {
    name: 'Librería El Faro',
    what: 'Friendly book club',
    when: 'Saturday 17:00',
    where: 'Ciudad de Mendoza',
    km: 1.5,
    rating: 4.8,
    perk: 'Free with any book',
    planTitle: 'Visit the Saturday book club, 17:00',
  },
  bando: {
    name: 'Escuela de Fuelle',
    what: 'Intro bandoneon lesson',
    when: 'Friday 18:00',
    where: 'Godoy Cruz, Mendoza',
    km: 3.1,
    rating: 4.9,
    perk: 'Instrument provided',
    planTitle: 'Try the intro bandoneon lesson, Fri 18:00',
  },
};

export const EVENTS: Record<GoalId, LocalEvent[]> = {
  tango: [
    {
      title: 'Milonga del Viernes',
      day: 'FRI',
      time: '21:30',
      when: 'Friday 21:30',
      where: 'Ciudad de Mendoza',
      note: 'Beginner hour at 21:30, social dancing from 22:30',
      price: 'Entry ARS 6,000',
      planTitle: 'Go to Milonga del Viernes, Fri 21:30',
      remind: 'Friday at 19:00',
    },
    {
      title: 'Práctica in the plaza',
      day: 'SUN',
      time: '18:00',
      when: 'Sunday 18:00',
      where: 'Plaza Independencia',
      note: 'Open air practice, come alone or with a friend',
      price: 'Free',
      planTitle: 'Go to the plaza práctica, Sun 18:00',
      remind: 'Sunday at 16:00',
    },
  ],
  paris: [
    {
      title: 'An evening in Paris: travel talk',
      day: 'WED',
      time: '19:00',
      when: 'Wednesday 19:00',
      where: 'Librería Viajera, Mendoza',
      note: 'Two travelers share their favorite quiet corners',
      price: 'Free',
      planTitle: 'Go to the Paris travel talk, Wed 19:00',
      remind: 'Wednesday at 17:00',
    },
  ],
  french: [
    {
      title: 'French film night',
      day: 'THU',
      time: '20:00',
      when: 'Thursday 20:00',
      where: 'Cine Universidad, Mendoza',
      note: 'Subtitled, with a short chat in easy French after',
      price: 'Entry ARS 3,000',
      planTitle: 'Go to French film night, Thu 20:00',
      remind: 'Thursday at 18:00',
    },
  ],
  run: [
    {
      title: 'Sunrise 5k in the park',
      day: 'SUN',
      time: '8:00',
      when: 'Sunday 8:00',
      where: 'Parque General San Martín',
      note: 'Untimed, friendly, walkers welcome',
      price: 'Free',
      planTitle: 'Run the Sunday sunrise 5k, 8:00',
      remind: 'Saturday at 20:00',
    },
  ],
  calm: [
    {
      title: 'Sunrise sit by the lake',
      day: 'SAT',
      time: '7:00',
      when: 'Saturday 7:00',
      where: 'Parque General San Martín',
      note: 'Twenty quiet minutes, then mate',
      price: 'Free',
      planTitle: 'Join the sunrise sit, Sat 7:00',
      remind: 'Friday at 21:00',
    },
  ],
  hike: [
    {
      title: 'Full moon walk, Cerro Arco',
      day: 'SAT',
      time: '18:30',
      when: 'Saturday 18:30',
      where: 'El Challao, Mendoza',
      note: 'Easy pace, bring a headlamp and a warm layer',
      price: 'Free',
      planTitle: 'Do the full moon walk, Sat 18:30',
      remind: 'Saturday at 15:00',
    },
  ],
  pottery: [
    {
      title: 'Open studio night',
      day: 'FRI',
      time: '18:00',
      when: 'Friday 18:00',
      where: 'Taller Barro Lento, Chacras',
      note: 'Try the wheel for an hour, no experience needed',
      price: 'Entry ARS 4,500',
      planTitle: 'Go to open studio night, Fri 18:00',
      remind: 'Friday at 16:00',
    },
  ],
  cook: [
    {
      title: 'Market tour and tasting',
      day: 'SAT',
      time: '10:00',
      when: 'Saturday 10:00',
      where: 'Mercado Central, Mendoza',
      note: 'Pick what is in season with a local cook',
      price: 'Entry ARS 5,000',
      planTitle: 'Join the market tour, Sat 10:00',
      remind: 'Friday at 20:00',
    },
  ],
  read: [
    {
      title: 'Silent reading hour',
      day: 'WED',
      time: '19:00',
      when: 'Wednesday 19:00',
      where: 'Café del Faro, Mendoza',
      note: 'Bring any book, read together, chat after',
      price: 'Free',
      planTitle: 'Go to the silent reading hour, Wed 19:00',
      remind: 'Wednesday at 17:30',
    },
  ],
  bando: [
    {
      title: 'Bandoneon live: tango trio',
      day: 'SAT',
      time: '21:00',
      when: 'Saturday 21:00',
      where: 'Teatro Independencia, Mendoza',
      note: 'Sit close and watch the bellows breathe',
      price: 'Entry ARS 8,000',
      planTitle: 'See the tango trio live, Sat 21:00',
      remind: 'Saturday at 18:00',
    },
  ],
};

export const MILESTONES: Record<GoalId, { done: number; total: number; milestone: string; unit: string }> = {
  tango: { done: 6, total: 8, milestone: '8 classes, the basic 8 feels easy', unit: 'classes' },
  paris: { done: 2, total: 5, milestone: 'Trip dates picked', unit: 'small steps' },
  french: { done: 7, total: 10, milestone: '10 café phrases by heart', unit: 'phrases' },
  run: { done: 3, total: 5, milestone: 'Run 5k without stopping', unit: 'easy runs' },
  calm: { done: 4, total: 7, milestone: 'Seven mornings in a row', unit: 'mornings' },
  hike: { done: 1, total: 3, milestone: 'First day hike done', unit: 'practice walks' },
  pottery: { done: 0, total: 1, milestone: 'First class booked', unit: 'step' },
  cook: { done: 3, total: 5, milestone: 'Five home dinners in a week', unit: 'dinners' },
  read: { done: 1, total: 2, milestone: 'Two books this month', unit: 'book' },
  bando: { done: 2, total: 3, milestone: 'First melody, both hands', unit: 'practice sessions' },
};

const LESSON_BODIES = [
  'A short clip picked for where you are right now.',
  'Watch once, try it once. That is the whole lesson.',
  'Small, clear and free to watch. A good next step.',
];

const REFRAMES = [
  'Worth a second look. It clicks faster the second time.',
  'You have come a way since you first saw this.',
  'A favorite from earlier, back for a quick refresh.',
];

/**
 * The rhythm of a 12 card stretch: about 5 videos, tidbits and tips, a local
 * place, an event, a progress nudge, a creator and a card from another goal.
 * Three variants keep later stretches from feeling like a rerun. This is a
 * rhythm, not a limit.
 */
const RHYTHMS: CardType[][] = [
  ['lesson', 'tidbit', 'school', 'tip', 'nudge', 'lesson', 'event', 'creator', 'future', 'lesson', 'recap', 'adjacent'],
  ['lesson', 'tip', 'lesson', 'event', 'tidbit', 'creator', 'lesson', 'school', 'nudge', 'lesson', 'tidbit', 'adjacent'],
  ['lesson', 'school', 'tidbit', 'lesson', 'tip', 'future', 'lesson', 'event', 'creator', 'nudge', 'lesson', 'adjacent'],
];

export const STRETCH = RHYTHMS[0].length;

export type FeedOptions = {
  /** Show nearby schools and local events. */
  local?: boolean;
};

function lastWord(title: string) {
  return title.split(' ').slice(-1)[0];
}

export function makeFeedItem(i: number, gids: GoalId[], opts: FeedOptions = {}): FeedItem {
  const list = gids.length ? gids : DEFAULT_GOALS;
  const local = opts.local ?? true;
  const round = Math.floor(i / STRETCH);
  const slot = i % STRETCH;
  let type: CardType = RHYTHMS[round % RHYTHMS.length][slot];
  if (!local && type === 'school') type = 'lesson';
  if (!local && type === 'event') type = 'tip';

  const gid = list[(i + round) % list.length];
  const g = getGoal(gid);
  const short = GOAL_SHORT[gid];
  const creator = CREATORS[gid];
  const imgs = GOAL_IMAGES[gid];
  const img = imgs[(i + round) % imgs.length];
  const id = `f${i}-${type}-${gid}`;
  const base = { id, type, goal: gid, index: i };
  const tips = TIPS[gid];

  if (type === 'lesson') {
    const pool = [...LESSONS[gid], ...MORE_LESSONS[gid]];
    // How many lessons of this goal came before this one, roughly.
    const seen = Math.floor((i * 5) / (STRETCH * list.length)) + (slot % 3);
    const n = seen % pool.length;
    const again = seen >= pool.length;
    const minutes = 4 + ((i * 3) % 9);
    const course = `Lesson ${n + 1} of a free ${pool.length} part course`;
    return {
      ...base,
      title: pool[n],
      body: again
        ? REFRAMES[(i + round) % REFRAMES.length]
        : `${course}. ${LESSON_BODIES[(i + round) % LESSON_BODIES.length]}`,
      img,
      meta: `${creator} · YouTube · ${minutes} min`,
      kicker: again ? `${short} lesson · again` : `${short} lesson`,
      planTitle: `Watch: ${pool[n]}`,
      takeaways: tips,
      creator,
      minutes,
      course,
    };
  }

  if (type === 'tidbit') {
    const pool = [...TIDBITS[gid], ...MORE_TIDBITS[gid]];
    const n = (round + slot) % pool.length;
    return {
      ...base,
      title: 'Did you know?',
      body: pool[n],
      img,
      meta: 'Tidbit · source linked',
      kicker: `${short} tidbit`,
      planTitle: `Share a ${short.toLowerCase()} fact with a friend`,
      takeaways: [],
      source: 'Fact checked, source linked',
    };
  }

  if (type === 'tip') {
    return {
      ...base,
      title: '3 beginner tips',
      body: 'Swipe sideways through the tips.',
      img,
      meta: `Summarized from ${creator}`,
      tips,
      kicker: `${short} tips`,
      planTitle: `Try one tip: ${TIP_DETAILS[gid][(i + round) % 3].title.replace(/\.$/, '')}`,
      takeaways: tips,
      creator,
      tipDetails: TIP_DETAILS[gid],
    };
  }

  if (type === 'school') {
    const place = PLACES[gid];
    return {
      ...base,
      title: place.name,
      body: `${place.what}, ${place.when}. ${place.where}. ${place.perk}.`,
      img: gid === 'tango' ? Images.studio : img,
      meta: `Nearby · ${place.km} km · ${place.rating} rating (demo data)`,
      kicker: 'Near you',
      planTitle: place.planTitle,
      takeaways: [`${place.what}, ${place.when}`, `${place.km} km away in ${place.where}`, place.perk],
      place,
    };
  }

  if (type === 'event') {
    const pool = EVENTS[gid];
    const event = pool[round % pool.length];
    return {
      ...base,
      title: event.title,
      body: `${event.when} · ${event.where}. ${event.note}.`,
      img: gid === 'tango' ? Images.milonga : img,
      meta: `Local event · ${event.price} (demo)`,
      kicker: 'This week near you',
      planTitle: event.planTitle,
      takeaways: [event.when, event.where, event.note],
      event,
    };
  }

  if (type === 'nudge') {
    const m = MILESTONES[gid];
    const left = Math.max(1, m.total - m.done);
    return {
      ...base,
      title: `${left} ${m.unit} away from your next milestone`,
      body: `${m.milestone}. You are closer than it feels.`,
      img,
      meta: 'From your plan',
      kicker: 'Your progress',
      planTitle: `One small step toward: ${g.title}`,
      takeaways: [],
      progress: { done: m.done, total: m.total, milestone: m.milestone },
    };
  }

  if (type === 'creator') {
    const pool = [...LESSONS[gid], ...MORE_LESSONS[gid]];
    const clips: Clip[] = [0, 1, 2].map((k) => ({
      title: pool[(round + k) % pool.length],
      img: imgs[(i + k) % imgs.length],
      minutes: 3 + ((i + k * 4) % 8),
    }));
    return {
      ...base,
      title: `${creator}, 3 best beginner clips`,
      body: `A teacher we picked for your goal, ${g.title}. Embeds only, so the creator keeps the views.`,
      img: gid === 'tango' ? Images.bandoneon : img,
      meta: 'Creator spotlight',
      kicker: 'Creator spotlight',
      planTitle: `Watch a clip from ${creator}`,
      takeaways: clips.map((c) => c.title),
      creator,
      clips,
    };
  }

  if (type === 'recap') {
    return {
      ...base,
      title: 'Your week so far',
      body: `Every card you scrolled was about your goals. ${g.title} is getting closer.`,
      img,
      meta: 'Recap',
      kicker: 'Recap',
      planTitle: `Pick one small step toward: ${g.title}`,
      takeaways: [],
    };
  }

  if (type === 'future') {
    return {
      ...base,
      title: 'You in 2027',
      body: `${g.title}. This is where the scrolling is taking you.`,
      img: g.fy ?? g.img,
      meta: 'Future you',
      kicker: 'You in 2027',
      planTitle: `One small step toward: ${g.title}`,
      takeaways: [],
    };
  }

  const others =
    list.length > 1
      ? list.filter((x) => x !== gid)
      : (['french', 'paris', 'run', 'calm'] as GoalId[]).filter((x) => x !== gid);
  const nx = others[(i + round) % others.length];
  const nextGoal = getGoal(nx);
  const nextLessons = LESSONS[nx];
  return {
    ...base,
    type: 'adjacent',
    title: `Next up: ${nextGoal.title}`,
    body: nextLessons[round % nextLessons.length],
    img: nextGoal.img,
    meta: `${CREATORS[nx]} · YouTube`,
    next: nx,
    kicker: 'More from your goals',
    planTitle: `Watch: ${nextLessons[round % nextLessons.length]}`,
    takeaways: TIPS[nx],
    creator: CREATORS[nx],
    clips: GOAL_IMAGES[nx].slice(0, 2).map((im, k) => ({
      title: nextLessons[(round + k) % nextLessons.length],
      img: im,
      minutes: 3 + k * 2,
    })),
  };
}

export function makeFeed(count: number, gids: GoalId[], opts: FeedOptions = {}): FeedItem[] {
  return Array.from({ length: count }, (_, i) => makeFeedItem(i, gids, opts));
}

/** The short label for "Stay on …" buttons, e.g. Tango. */
export function stayLabel(gid: GoalId) {
  return GOAL_SHORT[gid] ?? lastWord(getGoal(gid).title);
}

/* ------------------------------------------------------------------ */
/* Explore                                                             */
/* ------------------------------------------------------------------ */

export type ExploreCategory = 'all' | 'lessons' | 'tidbits' | 'tips' | 'places' | 'events' | 'creators';

export const EXPLORE_CATEGORIES: { id: ExploreCategory; label: string; types: CardType[] }[] = [
  { id: 'all', label: 'Everything', types: [] },
  { id: 'lessons', label: 'Lessons', types: ['lesson'] },
  { id: 'tidbits', label: 'Tidbits', types: ['tidbit'] },
  { id: 'tips', label: 'Tips', types: ['tip'] },
  { id: 'places', label: 'Places', types: ['school'] },
  { id: 'events', label: 'Events', types: ['event'] },
  { id: 'creators', label: 'Creators', types: ['creator'] },
];

/** What "Everything" browses: the feed-only cards (nudges, recaps, future you, dividers) stay in the feed. */
export const EXPLORE_TYPES: CardType[] = ['lesson', 'tidbit', 'tip', 'school', 'event', 'creator'];

/**
 * A browsable pool for Explore: the first stretches of the feed for the given
 * goals, without the feed-only cards (nudges, recaps, dividers) and without
 * near duplicates.
 */
export function makeExplorePool(gids: GoalId[], size = 72): FeedItem[] {
  const seen = new Set<string>();
  const out: FeedItem[] = [];
  for (const item of makeFeed(size, gids)) {
    if (!EXPLORE_TYPES.includes(item.type)) continue;
    const key = `${item.type}|${item.goal}|${item.type === 'tidbit' ? item.body : item.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function searchText(item: FeedItem): string {
  const g = getGoal(item.goal);
  return [
    item.title,
    item.body,
    item.kicker,
    item.meta,
    item.goalName ?? g.title,
    GOAL_SHORT[item.goal],
    item.creator,
    item.place?.name,
    item.place?.where,
    item.event?.where,
    ...(item.tips ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
