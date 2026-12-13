/**
 * The mock goal guesser: maps what a drop says (a link, its title, a caption,
 * a sentence) onto the goal taxonomy. Pure and deterministic: no network, no
 * clock, no randomness. A real model replaces it behind IntentService later.
 *
 * How it scores, in short:
 * - every signal is tokenized (accents folded, EN/ES stopwords dropped, light
 *   stemming, hashtags and handles split into known words);
 * - a goal earns credit when one of its names or keywords appears. Rare words
 *   count more than common ones, a whole phrase ("tango class", "learn guitar")
 *   more than a lone word, a word from the goal's name more than a keyword;
 * - where the words came from matters: title and free text 1.0, description
 *   0.75, hashtag 0.7, URL slug 0.65, account name 0.55, handle 0.5, site name 0.35;
 * - a place name is where, not what: "tango in Mendoza" is tango. A city, region
 *   or country speaks for a travel or outdoors goal only when nothing else is
 *   going on ("Mendoza", "a week in Paris") or the text is headed there
 *   ("visit Buenos Aires", "learn French before Paris");
 * - platforms (YouTube, TikTok, Instagram...) say nothing; a few sites carry a
 *   prior (Strava: running or cycling) that helps but never decides alone;
 * - confidence comes from the top score, the kind of evidence and the margin
 *   over the best goal from another area. With nothing to go on the answer is
 *   "low, no goal", never a confident guess.
 */
import { TAXONOMY, normalize, stem } from '@/src/data/taxonomy';
import type { Goal, GoalArea, GoalId } from '@/src/domain';

import { normalizeUrl, registrableDomain } from '../unfurl/parse';

export type GuessInput = {
  url?: string;
  /** The page or video title, or the caption, when we could read one. */
  title?: string;
  description?: string;
  /** Channel or account name. */
  author?: string;
  /** "@tangoclasses_ba". Also read from the URL when it names one. */
  handle?: string;
  /** Free text: what the user typed or said. */
  text?: string;
};

export type Confidence = 'high' | 'medium' | 'low';

export type GoalGuess = {
  /** Taxonomy id, e.g. "dance-tango". */
  goalId: GoalId;
  name: string;
  score: number;
  /** 0 to 1, from the score. */
  confidence: number;
  /** Why, in words: `"tango class" in the handle`. */
  why: string[];
};

export type Guess = {
  /** Up to three goals, best first. Empty when nothing matched. */
  goals: GoalGuess[];
  confidence: Confidence;
  /** A human-readable line on what the guess rests on. */
  note: string;
};

/* ---------------- tuning ---------------- */

type Source = 'text' | 'title' | 'description' | 'tag' | 'slug' | 'author' | 'handle' | 'host';

const SOURCE_WEIGHT: Record<Source, number> = { text: 1, title: 1, description: 0.75, tag: 0.7, slug: 0.65, author: 0.55, handle: 0.5, host: 0.35 };
const SOURCE_LABEL: Record<Source, string> = {
  text: 'your words', title: 'the title', description: 'the description', tag: 'a hashtag',
  slug: 'the link', author: 'the account name', handle: 'the handle', host: 'the site name',
};
/** Prose the author wrote about the content. Only these can make a guess "high". */
const STRONG: readonly Source[] = ['text', 'title', 'description'];

const PHRASE = 1.2; // a whole two word phrase
const LONG_PHRASE = 1.3; // three words or more
const LOOSE_PHRASE = 1.1; // all the words, not side by side
const IN_NAME = 1.1; // the word is in the goal's own name
const AMBIGUOUS_ALONE = 0.4; // "set", "solo", "present" on their own
const PLACE_AS_SETTING = 0.6; // "tango in Buenos Aires": the city is where, not what
const ORDER = [1, 0.85, 0.75]; // first thing mentioned, second, later
const REPEAT = 0.35; // the same goal seen again in another signal
const EXTRA = 0.5; // more words for the same goal in one signal
const KINSHIP = 0.3; // another matched goal from the same area backs this one up
const PRIOR_AREA = 0.15;

const MIN_SCORE = 0.3; // below this there is no guess at all
const MEDIUM = 0.45;
const HIGH = 0.85;
const KEEP_RATIO = 0.45; // runners-up must reach this share of the top score
const CLEAR_RATIO = 0.75; // a rival from another area this close makes it a toss-up

/* ---------------- words ---------------- */

const list = (text: string) => text.split(/\s+/).filter(Boolean);

const STOP = new Set(list(`
  a an the to of in on at for and or but my me i we you he she it is are was be been am do does did have has had
  want wanna need would like with without this that these those your our their its from by as so if then than too
  very just really also about into before after not can could should will im ive some any all each every how
  near around during while more most much many lot lots bit little
  un una unos unas el la los las de del en y e o u mi mis me yo tu tus te su sus que con sin cada por para al lo le
  se es son soy estoy esta este estos estas eso esa ese ser estar hay muy mas como cuando donde quiero quiere
  quisiera queremos necesito gustaria voy vamos ante hasta desde sobre entre pero porque ya si tambien todo todos
  toda todas algo cerca durante mientras mucho mucha muchos muchas poco
  http https www com org net html php amp
`));

/** Verbs that open a goal's name ("Learn guitar"). The goal is the noun; the verb only completes the phrase. */
const VERB_WORDS = list(`
  learn learning aprender practice practicing practicar take taking tomar start starting empezar comenzar try
  trying probar play playing jugar make making hacer build building armar visit visiting visitar get getting go
  going ir become keep keeping llevar find finding encontrar
`);

/** Everyday words that are also a keyword somewhere. Alone they are a hint at best. */
const AMBIGUOUS_WORDS = list(`
  give giving perform organize moving hosting listening row code drive draw type set try solo show muestra
  present presente club fire raise serve bow keys core trail pan cita citas bolsa carrera plancha plank peak pivot
  foil sabre foundation putting tackle inversion vertical casino gato practica taller torno cano vals coral
  colonia cologne cata auto carpa cerro refugio rescue retiro tarjeta swift unity react node blender excel cloud
  nube agile openings capitals memory memoria logic logica finals master masters maestria degree resume
  management communication comunicacion relationship confidence confianza purpose proposito panic boundaries
  limites offline unplug diario breath stretch splits steps pasos laps slopes pistas waves olas guantes hoops
  league liga torneo falls getaway summit cumbre knots nudos couple pareja partner love amor family familia
  friends amigos kids children hijos baby bebe meaning sentido relax rest descanso water agua doctor medico
  stairs escaleras strong fuerte space espacio maps mapas security history historia wood madera script scripts
  strings cuerdas brass vientos voz keyboard teclado scales escalas canvas lienzo pencil lapiz pattern moldes
  silver beads logo director cine drama prints scent rock amp festival pool soda emergency tidy orden tools
  herramientas desk escritorio cozy cuarto guests invitados camera camara photo photos foto fotos color colors
  colores salsa swing latin safari business negocio podcast podcasts band banda jam gig app equipo ruta
  dance dancing bailar baile music musica food comida travel viajar viaje sport fitness health salud money
  dinero plata work trabajo home casa life vida class classes clase clases idioma
`);

/** Words that turn the next thing into a setting: "tango in Buenos Aires", "yoga en Bali". */
const LOCATIVE = new Set(['in', 'en', 'at', 'near', 'around', 'from', 'desde', 'cerca']);

/**
 * The cities, regions and countries in the taxonomy's names and keywords. A place is matched as it is
 * written ("france", never "francés", which is the language), and on its own it is a setting, not a goal.
 * Landmarks (the Eiffel tower, the Obelisco) are not listed: seeing one is a reason to go.
 */
const PLACES = `
  mendoza, aconcagua, andes, buenos aires, san telmo, la boca, patagonia, bariloche, el chalten, torres del paine,
  iguazu, machu picchu, cusco, rio de janeiro, copacabana, brazil, brasil, mexico, cdmx, oaxaca, cancun, sudamerica,
  paris, france, francia, new york, nueva york, nyc, manhattan, tokyo, tokio, japan, japon, corea, rome, roma, italy,
  italia, london, londres, barcelona, alemania, greece, grecia, santorini, iceland, islandia, thailand, tailandia,
  bangkok, morocco, marruecos, marrakech, europe, europa, africa, kenya
`.split(',').map((place) => place.trim().split(/\s+/).filter((w) => !STOP.has(w)));
const PLACE_NAMES = new Set(PLACES.map((words) => words.join(' ')));
/** The one-word places. The stemmer folds "france" and "francés" together, so these match only themselves. */
const PLACE_WORDS = new Set(PLACES.filter((words) => words.length === 1).flat());

/** Goals you go somewhere for. A place name alone can only mean one of these. */
const PLACE_AREAS: ReadonlySet<GoalArea> = new Set<GoalArea>(['travel', 'outdoors']);

/** Words that make the next place a destination: "before Paris", "ahorrar para Japón", "viajar a Roma". */
const TOWARD = new Set(list('to before for visit visiting a al hacia antes para visitar conocer'));
/** Small words that may sit in between: "antes de París", "for my Paris trip". */
const BETWEEN = new Set(list('the my de del el la mi'));

const isNumber = (t: string) => /^\d+$/.test(t);

/* ---------------- index ---------------- */

type Unit = {
  goal: number;
  kind: 'name' | 'key';
  /** Stems to find, in order. */
  seq: string[];
  /** A keyword like "say no" that is only itself with its small words: matched word for word. */
  strict: boolean;
  /** The stems that carry the meaning (no numbers). */
  content: string[];
  /** A name with its verb: "learn guitar". Finding the whole of it is a phrase match. */
  lead?: string[];
  /** Nothing but a place name: "mendoza", "buenos aires", the "Paris" of "Visit Paris". */
  place: boolean;
  /** Its stems that are a one-word place here: "franc" in the keyword "france", not in the name "Aprender francés". */
  proper: Set<string>;
};

type Token = { stem: string; raw: string; stop: boolean };

type Index = {
  words: Set<string>;
  vocab: Set<string>;
  verbs: Set<string>;
  ambiguous: Set<string>;
  units: Unit[];
  byStem: Map<string, Unit[]>;
  nameCore: Set<string>[];
  idf: Map<string, number>;
  split: Set<string>;
  byId: Map<GoalId, number>;
};

let cached: Index | null = null;

function build(): Index {
  const words = new Set<string>();
  for (const g of TAXONOMY) for (const text of [g.name, g.nameEs, ...g.keywords]) for (const w of normalize(text).split(' ')) if (w) words.add(w);

  const stemOf = (word: string) => stemWith(words, word);
  const verbs = new Set(VERB_WORDS.map(stemOf));
  const ambiguous = new Set(AMBIGUOUS_WORDS.map(stemOf));
  const read = (text: string): Token[] =>
    normalize(text).split(' ').filter(Boolean).map((raw) => ({ raw, stem: stemOf(raw), stop: STOP.has(raw) }));

  const units: Unit[] = [];
  const nameCore: Set<string>[] = [];
  TAXONOMY.forEach((g, goal) => {
    const core = new Set<string>();
    for (const name of [g.name, g.nameEs]) {
      const said = read(name).filter((t) => !t.stop);
      const lead = said.map((t) => t.stem);
      const seq = lead.filter((t) => !verbs.has(t));
      const content = seq.filter((t) => !isNumber(t));
      if (!content.length) continue;
      content.forEach((t) => core.add(t));
      const place = isPlace(said.filter((t) => !verbs.has(t.stem)));
      units.push({ goal, kind: 'name', seq, strict: false, content, lead: lead.length > seq.length ? lead : undefined, place, proper: properOf(said) });
    }
    nameCore.push(core);
    for (const keyword of g.keywords) {
      const all = read(keyword);
      const said = all.filter((t) => !t.stop);
      const kept = said.map((t) => t.stem);
      const strict = all.length > 1 && kept.length <= 1;
      const seq = strict ? all.map((t) => t.stem) : kept;
      const content = kept.filter((t) => !isNumber(t));
      if (seq.length && content.length) units.push({ goal, kind: 'key', seq, strict, content, place: isPlace(said), proper: properOf(said) });
    }
  });

  const byStem = new Map<string, Unit[]>();
  const seen = new Map<string, Set<number>>();
  for (const u of units) {
    for (const t of new Set(u.seq)) byStem.set(t, [...(byStem.get(t) ?? []), u]);
    for (const t of u.content) seen.set(t, (seen.get(t) ?? new Set()).add(u.goal));
  }
  // Rare words say more than common ones: "milonga" beats "class".
  const idf = new Map<string, number>();
  for (const [t, goals] of seen) idf.set(t, Math.log(1 + TAXONOMY.length / goals.size) / Math.log(1 + TAXONOMY.length));

  // Words a handle or hashtag may be glued together from: "tangoclasses", "yogawithadriene".
  const split = new Set<string>();
  for (const w of [...words, ...STOP, ...list('class classes lesson lessons clases daily diario club studio school escuela academy academia coach life vida tips world time')]) {
    if (w.length < 3 || isNumber(w)) continue;
    split.add(w);
    if (w.length >= 4 && !w.endsWith('s')) split.add(`${w}s`);
  }

  return {
    words, verbs, ambiguous, units, byStem, nameCore, idf, split,
    vocab: new Set(byStem.keys()),
    byId: new Map(TAXONOMY.map((g, i) => [g.id, i])),
  };
}

const index = () => (cached ??= build());

const isPlace = (words: Token[]) => PLACE_NAMES.has(words.map((t) => t.raw).join(' '));
const properOf = (words: Token[]) => new Set(words.filter((t) => PLACE_WORDS.has(t.raw)).map((t) => t.stem));

/** The taxonomy's light stem, plus "saving" -> "save" and "runs" -> "run" when the base is a word we know. */
function stemWith(words: Set<string>, word: string): string {
  let w = word;
  if (w.length >= 7 && w.endsWith('ings')) w = w.slice(0, -1);
  if (w.length >= 6 && w.endsWith('ing')) {
    const base = w.slice(0, -3).replace(/([bdgmnprt])\1$/, '$1');
    if (words.has(`${base}e`)) return stem(`${base}e`);
    if (words.has(base)) return stem(base);
  }
  if (w.length === 4 && w.endsWith('s') && words.has(w.slice(0, 3))) return w.slice(0, 3);
  return stem(w);
}

/**
 * Splits a glued word into known words: "tangoclasses" -> tango, classes.
 * Strict (prose): the whole word must be known words. Loose (handles, site
 * names): half of it is enough, so "yogawithadriene" still gives yoga.
 */
function unglue(ix: Index, word: string, loose: boolean): string[] | null {
  if (word.length < 7 || word.length > 40 || /\d/.test(word)) return null;
  const cut = (min: number) => {
    // best[i]: the highest scoring split of the first i letters. Long pieces win.
    const best: { score: number; parts: string[] }[] = [{ score: 0, parts: [] }];
    for (let i = 1; i <= word.length; i++) {
      best[i] = { score: best[i - 1].score, parts: best[i - 1].parts };
      for (let len = min; len <= Math.min(i, 16); len++) {
        const piece = word.slice(i - len, i);
        const score = best[i - len].score + len * len;
        if (ix.split.has(piece) && score > best[i].score) best[i] = { score, parts: [...best[i - len].parts, piece] };
      }
    }
    const parts = best[word.length].parts;
    return { parts, covered: parts.reduce((n, p) => n + p.length, 0) };
  };
  const whole = cut(3);
  if (whole.covered === word.length && whole.parts.length > 1 && whole.parts.some((p) => p.length >= 4)) return whole.parts;
  if (!loose) return null;
  // One short known word inside a longer one proves nothing: "exam" in "example".
  const part = cut(4);
  const solid = part.parts.length > 1 || part.parts.some((p) => p.length >= 5);
  return solid && part.covered >= word.length / 2 ? part.parts : null;
}

function tokenize(ix: Index, text: string, loose: boolean): Token[] {
  // Handles and channel names: "YogaWithAdriene", "tango_classes".
  const spaced = loose ? text.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2') : text;
  const out: Token[] = [];
  const push = (raw: string) => out.push({ raw, stem: stemWith(ix.words, raw), stop: STOP.has(raw) });
  for (const raw of normalize(spaced).split(' ')) {
    if (!raw) continue;
    if (STOP.has(raw) || ix.vocab.has(stemWith(ix.words, raw))) push(raw);
    else (unglue(ix, raw, loose) ?? [raw]).forEach(push);
  }
  return out;
}

/* ---------------- matching ---------------- */

type Hit = {
  unit: Unit;
  type: 'single' | 'phrase' | 'loose';
  /** Where it starts and ends, as positions in the full token list. */
  start: number;
  end: number;
  words: string;
  /** Only an everyday word ("club", "music"): a hint at best. */
  alone: boolean;
  /** A place name and nothing more: the "Mendoza" of "tango in Mendoza", not "visit Mendoza". */
  place: boolean;
};

/** The positions where `seq` appears in order, letting up to `gap` other words sit between two of its words. */
function findRun(hay: string[], seq: string[], gap: number): number[] | null {
  for (let i = 0; i < hay.length; i++) {
    if (hay[i] !== seq[0]) continue;
    const at = [i];
    for (let k = 1; k < seq.length; k++) {
      const last = at[at.length - 1];
      let next = -1;
      for (let j = last + 1; j <= last + 1 + gap && j < hay.length; j++) {
        if (hay[j] === seq[k]) {
          next = j;
          break;
        }
      }
      if (next < 0) break;
      at.push(next);
    }
    if (at.length === seq.length) return at;
  }
  return null;
}

function matchUnit(ix: Index, unit: Unit, all: Token[], kept: number[]): Hit | null {
  const hit = (type: Hit['type'], at: number[], led = false): Hit | null => {
    // A place is only itself, both ways: "francés" is not France, and "France" is not "francés".
    if (!at.every((i) => PLACE_WORDS.has(all[i].raw) === unit.proper.has(all[i].stem))) return null;
    return {
      unit, type, start: at[0], end: type === 'loose' ? at[0] : at[at.length - 1],
      words: at.map((i) => all[i].raw).join(type === 'loose' ? ' + ' : ' '),
      alone: type === 'single' && unit.content.every((t) => ix.ambiguous.has(t)),
      place: unit.place && !led,
    };
  };
  if (unit.strict) {
    const run = findRun(all.map((t) => t.stem), unit.seq, 0);
    return run ? hit('phrase', run) : null;
  }
  const stems = kept.map((i) => all[i].stem);
  const lead = unit.lead ? findRun(stems, unit.lead, 1) : null;
  if (lead) return hit('phrase', lead.map((i) => kept[i]), true);
  const run = findRun(stems, unit.seq, 1);
  if (run) return hit(unit.seq.length > 1 ? 'phrase' : 'single', run.map((i) => kept[i]));
  if (unit.seq.length < 2) return null;
  const at = unit.seq.map((t) => stems.indexOf(t));
  if (at.some((i) => i < 0)) return null;
  return hit('loose', at.map((i) => kept[i]).sort((x, y) => x - y));
}

type Evidence = { credit: number; tokens: string[]; source: Source | 'prior'; why: string; named: boolean };

/** Every name and keyword found in one signal. */
function readSignal(ix: Index, source: Source, text: string): { all: Token[]; hits: Hit[] } {
  const loose = source === 'handle' || source === 'author' || source === 'host' || source === 'tag';
  const all = tokenize(ix, text, loose);
  const kept = all.flatMap((t, i) => (t.stop ? [] : [i]));
  const candidates = new Set<Unit>();
  for (const t of all) for (const u of ix.byStem.get(t.stem) ?? []) candidates.add(u);
  const hits: Hit[] = [];
  for (const u of candidates) {
    const hit = matchUnit(ix, u, all, kept);
    if (hit) hits.push(hit);
  }
  return { all, hits };
}

/** "before Paris", "viajar a la Patagonia": the place in this hit is where the text is headed. */
function headedTo(all: Token[], hit: Hit): boolean {
  let i = hit.start - 1;
  while (i >= 0 && BETWEEN.has(all[i].raw)) i--;
  if (i < 0 || !TOWARD.has(all[i].raw)) return false;
  // "a" is also the English article: "a Mendoza running club" is a club, not a trip.
  const next = all[hit.end + 1];
  return all[i].raw !== 'a' || !next || next.stop || isNumber(next.raw);
}

/** What the hits of one signal are worth, goal by goal. */
function scoreSignal(ix: Index, source: Source, all: Token[], hits: Hit[], counts: (hit: Hit) => boolean): Map<number, Evidence[]> {
  const into = new Map<number, Evidence[]>();

  // What is mentioned first counts most. Overlapping hits are one mention. A place left out as the
  // setting is still a mention, so the words after it are worth what they always were.
  const spans = [...hits].sort((a, b) => a.start - b.start || b.end - a.end);
  const mention = new Map<Hit, number>();
  let rank = -1;
  let reach = -1;
  for (const h of spans) {
    if (h.start > reach) rank++;
    reach = Math.max(reach, h.end);
    mention.set(h, rank);
  }

  for (const h of hits) {
    if (!counts(h)) continue;
    const { unit } = h;
    const goal = TAXONOMY[unit.goal];
    const rare = Math.max(...unit.content.map((t) => ix.idf.get(t) ?? 0));
    const inName = unit.kind === 'name' || unit.content.some((t) => ix.nameCore[unit.goal].has(t));
    const { alone } = h;
    const setting = goal.area === 'travel' && mention.get(h)! > 0 && h.start > 0 && LOCATIVE.has(all[h.start - 1].raw);
    const credit =
      SOURCE_WEIGHT[source] * rare *
      (h.type === 'phrase' ? (unit.seq.length > 2 || (unit.lead?.length ?? 0) > 2 ? LONG_PHRASE : PHRASE) : h.type === 'loose' ? LOOSE_PHRASE : 1) *
      (inName ? IN_NAME : 1) *
      (alone ? AMBIGUOUS_ALONE : 1) *
      (setting ? PLACE_AS_SETTING : 1) *
      ORDER[Math.min(mention.get(h)!, ORDER.length - 1)];
    const named = h.type !== 'single' || (inName && !alone);
    into.set(unit.goal, [...(into.get(unit.goal) ?? []), { credit, tokens: unit.content, source, why: `“${h.words}” in ${SOURCE_LABEL[source]}`, named }]);
  }
  return into;
}

/** Several hits for one goal in one signal: the best counts in full, new words after it count half. */
function combine(evidence: Evidence[]): { score: number; used: Evidence[] } {
  const sorted = [...evidence].sort((a, b) => b.credit - a.credit);
  const covered = new Set<string>();
  const used: Evidence[] = [];
  let score = 0;
  for (const e of sorted) {
    const fresh = e.tokens.filter((t) => !covered.has(t));
    if (!fresh.length) continue;
    score += (used.length ? EXTRA : 1) * e.credit * (fresh.length / e.tokens.length);
    fresh.forEach((t) => covered.add(t));
    used.push(e);
  }
  return { score, used };
}

/* ---------------- sites ---------------- */

/** Sites that host anything. Their name says nothing about the goal. */
const NEUTRAL = new Set(list(`
  youtube.com youtu.be tiktok.com instagram.com facebook.com fb.watch x.com twitter.com pinterest.com pin.it
  medium.com reddit.com substack.com wikipedia.org google.com bing.com threads.net twitch.tv vimeo.com
  tumblr.com wordpress.com blogspot.com linktr.ee whatsapp.com telegram.org t.me amazon.com bit.ly
`));

type Prior = { about: string; strength: number; goals: GoalId[]; areas: GoalArea[] };
const prior = (about: string, strength: number, goals: string, areas: GoalArea[]): Prior => ({ about, strength, goals: list(goals), areas });

/** What a site is usually about. A nudge, strong only where the site is about one thing. */
const PRIORS: Record<string, Prior> = {
  'strava.com': prior('running or cycling', 0.4, 'run-10k ride-100-km', ['fitness']),
  'garmin.com': prior('running or cycling', 0.35, 'run-10k ride-100-km', ['fitness']),
  'runkeeper.com': prior('running', 0.5, 'run-10k run-5k', ['fitness']),
  'parkrun.com': prior('running', 0.5, 'run-5k run-10k', ['fitness']),
  'komoot.com': prior('hiking or cycling', 0.4, 'go-hiking ride-100-km', ['outdoors', 'fitness']),
  'alltrails.com': prior('hiking', 0.5, 'go-hiking multi-day-trek', ['outdoors']),
  'wikiloc.com': prior('hiking', 0.5, 'go-hiking multi-day-trek', ['outdoors']),
  'duolingo.com': prior('learning a language', 0.35, 'learn-english learn-spanish learn-french', ['languages']),
  'babbel.com': prior('learning a language', 0.35, 'learn-english learn-spanish learn-french', ['languages']),
  'busuu.com': prior('learning a language', 0.35, 'learn-english learn-spanish learn-french', ['languages']),
  'italki.com': prior('learning a language', 0.35, 'find-a-language-partner learn-english learn-spanish', ['languages']),
  'spotify.com': prior('music', 0.3, 'go-to-more-concerts learn-music-by-ear', ['music']),
  'soundcloud.com': prior('music', 0.3, 'produce-music go-to-more-concerts', ['music']),
  'bandcamp.com': prior('music', 0.3, 'go-to-more-concerts produce-music', ['music']),
  'ultimate-guitar.com': prior('guitar', 0.5, 'learn-guitar learn-electric-guitar', ['music']),
  'justinguitar.com': prior('guitar', 0.5, 'learn-guitar learn-electric-guitar', ['music']),
  'goodreads.com': prior('reading', 0.5, 'read-24-books join-a-book-club', ['learning']),
  'thestorygraph.com': prior('reading', 0.5, 'read-24-books join-a-book-club', ['learning']),
  'audible.com': prior('books', 0.4, 'read-24-books listen-to-more-podcasts', ['learning']),
  'allrecipes.com': prior('cooking', 0.5, 'cook-at-home', ['cooking']),
  'epicurious.com': prior('cooking', 0.5, 'cook-at-home', ['cooking']),
  'bonappetit.com': prior('cooking', 0.5, 'cook-at-home', ['cooking']),
  'seriouseats.com': prior('cooking', 0.5, 'cook-at-home', ['cooking']),
  'cookpad.com': prior('cooking', 0.5, 'cook-at-home', ['cooking']),
  'recetasgratis.net': prior('cooking', 0.5, 'cook-at-home', ['cooking']),
  'headspace.com': prior('meditation', 0.5, 'meditate-every-morning', ['mindfulness']),
  'calm.com': prior('meditation', 0.5, 'meditate-every-morning', ['mindfulness']),
  'insighttimer.com': prior('meditation', 0.5, 'meditate-every-morning', ['mindfulness']),
  'github.com': prior('coding', 0.4, 'learn-to-code contribute-to-open-source', ['tech']),
  'freecodecamp.org': prior('coding', 0.5, 'learn-to-code', ['tech']),
  'codecademy.com': prior('coding', 0.5, 'learn-to-code', ['tech']),
  'leetcode.com': prior('coding', 0.5, 'learn-to-code', ['tech']),
  'coursera.org': prior('online courses', 0.4, 'take-an-online-course', ['learning']),
  'udemy.com': prior('online courses', 0.4, 'take-an-online-course', ['learning']),
  'edx.org': prior('online courses', 0.4, 'take-an-online-course', ['learning']),
  'khanacademy.org': prior('online courses', 0.4, 'take-an-online-course', ['learning']),
  'platzi.com': prior('online courses', 0.4, 'take-an-online-course', ['learning']),
  'chess.com': prior('chess', 0.6, 'learn-chess', ['learning']),
  'lichess.org': prior('chess', 0.6, 'learn-chess', ['learning']),
  'linkedin.com': prior('work', 0.3, 'get-a-new-job build-my-network', ['career']),
  'indeed.com': prior('finding a job', 0.5, 'get-a-new-job', ['career']),
  'glassdoor.com': prior('finding a job', 0.5, 'get-a-new-job', ['career']),
  'ynab.com': prior('budgeting', 0.5, 'make-a-budget track-my-spending', ['money']),
  'nerdwallet.com': prior('personal finance', 0.4, 'learn-personal-finance save-money-every-month', ['money']),
  'investopedia.com': prior('investing', 0.4, 'start-investing learn-personal-finance', ['money']),
  'airbnb.com': prior('travel', 0.3, 'weekend-getaways solo-trip', ['travel']),
  'booking.com': prior('travel', 0.3, 'weekend-getaways solo-trip', ['travel']),
  'tripadvisor.com': prior('travel', 0.3, 'weekend-getaways solo-trip', ['travel']),
  'lonelyplanet.com': prior('travel', 0.3, 'backpack-south-america solo-trip', ['travel']),
  'ravelry.com': prior('knitting', 0.6, 'learn-to-knit', ['creativity']),
};

function siteOf(host: string): { neutral: boolean; prior?: Prior; domain: string } {
  const domain = registrableDomain(host);
  const key = [host, domain].find((h) => PRIORS[h] || NEUTRAL.has(h));
  const pinterest = /(^|\.)pinterest\./.test(host);
  return { domain, prior: key ? PRIORS[key] : undefined, neutral: pinterest || (!!key && NEUTRAL.has(key)) };
}

/* ---------------- the guess ---------------- */

const same = (a?: string, b?: string) => !!a && !!b && normalize(a) === normalize(b);

export function guessGoals(input: GuessInput): Guess {
  const ix = index();
  const link = input.url ? normalizeUrl(input.url) : null;
  const site = link ? siteOf(link.host) : null;

  // A title that is only the URL read back ("Instagram reel", the slug, "TikTok video by @x") is not
  // a second witness: the slug and the handle are already read from the link, at their own weight.
  const made = link && input.title ? new RegExp(`^${link.platform}( [a-z]+){0,3} (@[\\w.]+)$`).exec(input.title.trim()) : null;
  const echo = !!link && (same(input.title, link.title) || same(input.title, link.slug));
  const title = input.title && !made && !echo && !/^https?:\/\//i.test(input.title.trim()) ? input.title : undefined;
  const handle = input.handle ?? link?.handle ?? made?.[2];
  const signals: [Source, string | undefined][] = [
    ['text', input.text],
    ['title', title],
    ['description', input.description],
    ['tag', link?.tags?.join(' ')],
    ['slug', link?.slug],
    ['author', same(input.author, handle) ? undefined : input.author],
    ['handle', handle],
    ['host', link && site && !site.neutral && !site.prior ? site.domain.split('.')[0] : undefined],
  ];

  const read = signals.flatMap(([source, text]) => (text?.trim() ? [{ source, ...readSignal(ix, source, text) }] : []));

  // A place name is where, not what. It backs a goal the other words already speak for ("hike" + "Aconcagua",
  // "learn French" + "Paris"). Otherwise it can only mean a goal you go somewhere for, and only while nothing
  // else is going on ("Mendoza", "a week in Paris", "solo trip Paris") or the text is headed there ("before Paris").
  // "Something else" is an activity that is not about going places, in any signal of the drop ("running club
  // Mendoza"). An everyday word alone ("Paris with friends") is too little to turn the place into a setting.
  const goesPlaces = (h: Hit) => PLACE_AREAS.has(TAXONOMY[h.unit.goal].area);
  const rest = read.flatMap((s) => s.hits.filter((h) => !h.place));
  const spoken = new Set(rest.map((h) => h.unit.goal));
  const busy = rest.some((h) => !h.alone && !goesPlaces(h));
  const stays = (h: Hit, all: Token[]) => !h.place || spoken.has(h.unit.goal) || (goesPlaces(h) && (!busy || headedTo(all, h)));

  // goal -> its score in each signal
  const perGoal = new Map<number, { score: number; used: Evidence[] }[]>();
  for (const { source, all, hits } of read) {
    const found = scoreSignal(ix, source, all, hits, (h) => stays(h, all));
    for (const [goal, evidence] of found) perGoal.set(goal, [...(perGoal.get(goal) ?? []), combine(evidence)]);
  }

  type Row = { goal: number; score: number; used: Evidence[] };
  let rows: Row[] = [...perGoal].map(([goal, parts]) => {
    const sorted = [...parts].sort((a, b) => b.score - a.score);
    return { goal, score: sorted[0].score + REPEAT * sorted.slice(1).reduce((n, p) => n + p.score, 0), used: sorted.flatMap((p) => p.used) };
  });

  // Goals from the same area that rest on different words back each other up: tango + milonga.
  const backed = rows.map((row) => {
    const mine = new Set(row.used.flatMap((e) => e.tokens));
    const kin = rows.filter((o) => o !== row && TAXONOMY[o.goal].area === TAXONOMY[row.goal].area && !o.used.some((e) => e.tokens.some((t) => mine.has(t))));
    return kin.length ? KINSHIP * Math.min(row.score, Math.max(...kin.map((o) => o.score))) : 0;
  });
  rows = rows.map((row, i) => ({ ...row, score: row.score + backed[i] }));

  if (site?.prior) {
    const { about, strength, goals, areas } = site.prior;
    const why = `${site.domain} is usually about ${about}`;
    for (const row of rows) if (areas.includes(TAXONOMY[row.goal].area)) row.score += PRIOR_AREA;
    goals.forEach((id, rank) => {
      const goal = ix.byId.get(id);
      if (goal === undefined) return;
      const credit = strength * (1 - 0.1 * rank);
      const evidence: Evidence = { credit, tokens: [], source: 'prior', why, named: false };
      const row = rows.find((r) => r.goal === goal);
      if (row) [row.score, row.used] = [row.score - (areas.includes(TAXONOMY[goal].area) ? PRIOR_AREA : 0) + REPEAT * credit + PRIOR_AREA, [...row.used, evidence]];
      else rows.push({ goal, score: credit, used: [evidence] });
    });
  }

  rows.sort((a, b) => b.score - a.score || a.goal - b.goal);
  const top = rows[0];
  if (!top || top.score < MIN_SCORE) return { goals: [], confidence: 'low', note: nothingNote(input, link?.title) };

  const area = TAXONOMY[top.goal].area;
  const rival = rows.find((r) => TAXONOMY[r.goal].area !== area);
  const clear = !rival || rival.score <= CLEAR_RATIO * top.score;
  const told = top.used.some((e) => e.source !== 'prior' && STRONG.includes(e.source as Source));
  const named = top.used.some((e) => e.named) || new Set(top.used.flatMap((e) => e.tokens)).size > 1;
  const confidence: Confidence = top.score >= HIGH && told && named && clear ? 'high' : top.score >= MEDIUM ? 'medium' : 'low';

  const goals = rows
    .filter((r) => r.score >= Math.max(MIN_SCORE, KEEP_RATIO * top.score))
    .slice(0, 3)
    .map((r) => ({
      goalId: TAXONOMY[r.goal].id,
      name: TAXONOMY[r.goal].name,
      score: round(r.score),
      confidence: round(Math.min(0.99, 1 - Math.exp(-r.score / 0.7))),
      why: [...new Set(r.used.map((e) => e.why))],
    }));

  const lead = goals[0];
  const tail =
    confidence === 'high' ? ''
    : confidence === 'medium' ? (goals.length > 1 && !clear ? ' It could be more than one thing, so pick.' : '')
    : ' Not enough to be sure.';
  return { goals, confidence, note: `${lead.name}: ${lead.why.slice(0, 2).join(', ')}.${tail}` };
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function nothingNote(input: GuessInput, linkTitle?: string): string {
  const said = [input.text, input.title, input.description].some((t) => t?.trim());
  if (said) return 'Nothing in those words points to a goal yet.';
  if (linkTitle) return `${linkTitle}: the link alone does not say what it is about.`;
  return 'Nothing to read yet.';
}

/** The taxonomy goal behind a guess, for callers that want its area or Spanish name. */
export function guessedGoal(guess: GoalGuess): Goal | undefined {
  return TAXONOMY[index().byId.get(guess.goalId) ?? -1];
}
