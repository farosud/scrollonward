import { TAXONOMY_TO_DEMO, getGoal } from '@/src/data/goals';
import { byId } from '@/src/data/taxonomy';

import { mockAi, toIntentGuess } from '../../ai';
import { guessInputFor, mockIntent } from '../../mocks';
import { normalizeUrl, plainCard } from '../../unfurl/parse';
import { demoPick } from '../demo';
import { guessGoals, type Confidence, type GuessInput } from '../guess';

const REEL = 'https://www.instagram.com/reel/C8xYz12abCd/';
const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

const ids = (input: GuessInput) => guessGoals(input).goals.map((g) => g.goalId);

/** [what it is, the input, the goal that must come first, allowed confidence, goals that must also be offered] */
type Case = [name: string, input: GuessInput, first: string, confidence: Confidence[], also?: string[]];

const LINKS: Case[] = [
  ['Instagram reel with a Spanish caption', { url: REEL, title: 'Tango en Buenos Aires: milonga night' }, 'dance-tango', ['high', 'medium'], ['go-to-a-milonga']],
  ['Instagram reel posted by a tango account', { url: 'https://www.instagram.com/tangoclasses_ba/reel/C8xYz12abCd/' }, 'dance-tango', ['medium']],
  ['Instagram reel, handle passed on its own', { url: REEL, handle: 'tangoclasses_ba' }, 'dance-tango', ['medium']],
  ['Instagram profile of a tango school', { url: 'https://www.instagram.com/tangoclasses_ba/' }, 'dance-tango', ['medium']],
  ['Instagram hashtag page', { url: 'https://www.instagram.com/explore/tags/tangoargentino/' }, 'dance-tango', ['medium']],
  ['TikTok recipe video', { url: 'https://www.tiktok.com/@chef.marco/video/123', title: 'easy 15 minute pasta carbonara' }, 'cook-italian', ['high', 'medium']],
  ['TikTok caption with hashtags', { url: 'https://www.tiktok.com/@x/video/7301', title: 'POV: your first sourdough loaf #sourdough #breadtok #baking' }, 'learn-to-bake-bread', ['high']],
  ['YouTube yoga video', { url: YT, title: 'Beginner yoga flow for flexibility' }, 'practice-yoga', ['high'], ['get-flexible']],
  ['YouTube lesson, channel named after the topic', { url: YT, title: 'Learn guitar in 10 days - lesson 1', author: 'JustinGuitar' }, 'learn-guitar', ['high']],
  ['YouTube video in Spanish', { url: YT, title: 'Tango para principiantes: el abrazo' }, 'dance-tango', ['high']],
  ['Strava activity with a title', { url: 'https://www.strava.com/activities/123', title: 'training for my first marathon' }, 'run-marathon', ['high']],
  ['Pinterest pin with a readable slug', { url: 'https://www.pinterest.com/pin/how-to-save-your-first-10000--123456789/' }, 'save-money-every-month', ['medium']],
  ['Medium story with a readable slug', { url: 'https://medium.com/@jane/how-to-save-your-first-10000-3f2a9c1d7b21' }, 'save-money-every-month', ['medium']],
  ['article with a readable slug', { url: 'https://example.com/blog/how-to-save-your-first-10000/' }, 'save-money-every-month', ['medium']],
  ['Wikipedia page', { url: 'https://en.wikipedia.org/wiki/Tango' }, 'dance-tango', ['medium']],
  ['Duolingo course', { url: 'https://www.duolingo.com/course/fr/en/Learn-French' }, 'learn-french', ['medium']],
  ['news article about running', { url: 'https://www.nytimes.com/2026/01/02/well/how-to-start-running.html' }, 'run-5k', ['medium'], ['run-10k']],
  ['article with its real title and description', { url: 'https://example.com/p/8841', title: 'Cómo empezar a meditar', description: 'Diez minutos de respiración cada mañana para bajar el estrés.' }, 'meditate-every-morning', ['high']],
];

const TEXTS: Case[] = [
  ['EN marathon', { text: 'training for my first marathon' }, 'run-marathon', ['high']],
  ['ES guitar', { text: 'quiero aprender guitarra' }, 'learn-guitar', ['high']],
  ['EN French, with Paris as a maybe', { text: 'I want to learn French before Paris' }, 'learn-french', ['high'], ['visit-paris']],
  ['ES meditation', { text: 'meditar 10 minutos cada mañana' }, 'meditate-every-morning', ['high']],
  ['EN the sample text', { text: 'I want to feel strong and run 10k without stopping' }, 'run-10k', ['high']],
  ['EN the sample voice note', { text: 'Something calm in the mornings, maybe meditation' }, 'meditate-every-morning', ['high']],
  ['EN plural and stem', { text: 'read more books this year' }, 'read-24-books', ['high']],
  ['ES plural', { text: 'quiero leer más libros' }, 'read-24-books', ['high']],
  ['ES accents and gerund', { text: 'estoy aprendiendo cerámica' }, 'pottery-class', ['high', 'medium']],
  ['ES phrase beats word', { text: 'aprender a cocinar pastas caseras' }, 'make-fresh-pasta', ['high'], ['cook-italian']],
  ['EN phrase beats word', { text: 'half marathon in october' }, 'run-half-marathon', ['high'], ['run-marathon']],
  ['EN the phrase names another goal', { text: 'tango music by Piazzolla' }, 'learn-bandoneon', ['high'], ['dance-tango']],
  ['ES saving', { text: 'ahorrar plata todos los meses' }, 'save-money-every-month', ['high']],
  ['ES quitting', { text: 'dejar de fumar' }, 'quit-smoking', ['high']],
  ['EN two goals at once', { text: 'learn piano and guitar' }, 'learn-piano', ['high'], ['learn-guitar']],
  ['ES Paris', { text: 'viajar a París y ver la torre Eiffel' }, 'visit-paris', ['high']],
  ['EN -ing form', { text: 'saving for a rainy day' }, 'save-money-every-month', ['medium']],
];

describe('guessGoals', () => {
  it.each([...LINKS, ...TEXTS])('%s', (_name, input, first, confidence, also = []) => {
    const guess = guessGoals(input);
    expect(guess.goals[0]?.goalId).toBe(first);
    expect(confidence).toContain(guess.confidence);
    expect(guess.goals.length).toBeLessThanOrEqual(3);
    for (const id of also) expect(guess.goals.map((g) => g.goalId)).toContain(id);
    // Every goal is a real taxonomy goal, carries its name and says why.
    for (const g of guess.goals) {
      expect(byId(g.goalId)?.name).toBe(g.name);
      expect(g.why.length).toBeGreaterThan(0);
      expect(g.confidence).toBeGreaterThan(0);
      expect(g.confidence).toBeLessThan(1);
    }
    expect(guess.note).toContain(guess.goals[0].name);
  });

  describe('when there is nothing to go on', () => {
    it.each<[string, GuessInput]>([
      ['a bare Instagram reel', { url: REEL }],
      ['a bare Instagram post', { url: 'https://www.instagram.com/p/C8xYz12abCd/?igshid=abc' }],
      ['a bare YouTube video', { url: YT }],
      ['a TikTok short link', { url: 'https://vm.tiktok.com/ZMabc123/' }],
      ['a TikTok from an account with a plain name', { url: 'https://www.tiktok.com/@scout2015/video/6718335390845095173' }],
      ['an X post', { url: 'https://x.com/someone/status/1790000000000000000' }],
      ['an article with an id for a path', { url: 'https://example.com/p/8841' }],
      ['small talk', { text: 'hello there' }],
      ['a wish with no goal in it', { text: 'I want to be happier' }],
      ['a word one letter from a goal', { text: 'mango smoothie' }],
      ['words that are only fillers', { text: 'quiero aprender algo nuevo' }],
      ['nothing', {}],
    ])('%s gives no goal, with low confidence', (_name, input) => {
      const guess = guessGoals(input);
      expect(guess.goals).toEqual([]);
      expect(guess.confidence).toBe('low');
      expect(guess.note).not.toBe('');
    });

    it('never answers tango for a link that does not say tango', () => {
      for (const url of [REEL, YT, 'https://www.tiktok.com/@chef.marco/video/123', 'https://example.com/blog/how-to-save-your-first-10000/']) {
        expect(ids({ url })).not.toContain('dance-tango');
        expect(ids({ url })).not.toContain('learn-bandoneon');
      }
    });
  });

  describe('weak evidence stays low', () => {
    it.each<[string, GuessInput, string]>([
      ['a site prior alone (Strava)', { url: 'https://www.strava.com/activities/123' }, 'run-10k'],
      ['a site prior alone (Spotify)', { url: 'https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO' }, 'go-to-more-concerts'],
      ['an everyday word that is also a keyword', { text: 'the rock' }, 'learn-electric-guitar'],
      ['a word from a song title', { url: YT, title: 'Rick Astley - Never Gonna Give You Up (Official Video)' }, 'give-to-charity'],
    ])('%s', (_name, input, candidate) => {
      const guess = guessGoals(input);
      expect(guess.confidence).toBe('low');
      expect(guess.goals[0].goalId).toBe(candidate);
      expect(guess.note).toMatch(/Not enough to be sure/);
    });

    it('offers both readings of an ambiguous site', () => {
      expect(ids({ url: 'https://www.strava.com/activities/123' })).toEqual(['run-10k', 'ride-100-km']);
    });
  });

  it('weights a title above a slug above a handle', () => {
    const score = (input: GuessInput) => guessGoals(input).goals.find((g) => g.goalId === 'practice-yoga')?.score ?? 0;
    const title = score({ url: YT, title: 'Morning yoga' });
    const slug = score({ url: 'https://example.com/blog/morning-yoga/' });
    const handle = score({ url: 'https://www.instagram.com/morning.yoga/' });
    expect(title).toBeGreaterThan(slug);
    expect(slug).toBeGreaterThan(handle);
    expect(handle).toBeGreaterThan(0);
  });

  it('treats platforms as neutral and lets a site prior help, not decide', () => {
    const plain = guessGoals({ url: YT, title: 'training for my first marathon' });
    const strava = guessGoals({ url: 'https://www.strava.com/activities/123', title: 'training for my first marathon' });
    expect(plain.goals[0].goalId).toBe('run-marathon');
    expect(strava.goals[0].score).toBeGreaterThan(plain.goals[0].score);
    // A language site does not turn a pasta video into a language goal.
    expect(ids({ url: 'https://www.duolingo.com/blog/post', title: 'easy 15 minute pasta carbonara' })[0]).toBe('cook-italian');
  });

  it('prefers the phrase to the word', () => {
    expect(ids({ text: 'dance tango' })[0]).toBe('dance-tango');
    expect(ids({ text: 'learn guitar' })[0]).toBe('learn-guitar');
    expect(ids({ text: 'electric guitar riffs' })[0]).toBe('learn-electric-guitar');
    const phrase = guessGoals({ text: 'learn guitar' }).goals[0].score;
    const word = guessGoals({ text: 'a guitar' }).goals[0].score;
    expect(phrase).toBeGreaterThan(word);
  });

  describe('place names are where, not what', () => {
    const RUNNING = ['run-5k', 'run-10k', 'run-half-marathon', 'run-marathon', 'join-a-running-club'];

    it.each<[string, string[]]>([
      ['learn tango in Mendoza', ['dance-tango']],
      ['tango in Mendoza', ['dance-tango']],
      ['tango Mendoza', ['dance-tango']],
      ['clases de francés en Buenos Aires', ['learn-french']],
      ['yoga in Barcelona', ['practice-yoga']],
      ['pizza in Rome', ['cook-italian']],
    ])('"%s" is the activity alone', (text, goals) => {
      expect(ids({ text })).toEqual(goals);
    });

    it('keeps the running goals of "running club Mendoza" and drops the mountain', () => {
      for (const text of ['running club Mendoza', 'Mendoza running club', 'join a Mendoza running club']) {
        const goals = ids({ text });
        expect(goals).not.toContain('hike-aconcagua');
        expect(goals.some((id) => RUNNING.includes(id))).toBe(true);
      }
      expect(RUNNING).toContain(ids({ text: 'running club Mendoza' })[0]);
    });

    it('still reads a place with the activity it is known for', () => {
      expect(ids({ text: 'hike Aconcagua' })).toEqual(['hike-aconcagua', 'go-hiking']);
      expect(ids({ text: 'trekking en Mendoza' })[0]).toBe('hike-aconcagua');
    });

    it.each<[string, string]>([
      ['Mendoza', 'hike-aconcagua'],
      ['Aconcagua', 'hike-aconcagua'],
      ['a week in Paris', 'visit-paris'],
      ['Paris with friends', 'visit-paris'],
      ['France', 'visit-paris'],
      ['Buenos Aires', 'visit-buenos-aires'],
      ['visitar Buenos Aires', 'visit-buenos-aires'],
      ['visit Buenos Aires', 'visit-buenos-aires'],
    ])('"%s" alone is the place goal, and only that', (text, goal) => {
      expect(ids({ text })).toEqual([goal]);
    });

    it('reads a demonym as the language or the food, never the place', () => {
      expect(ids({ text: 'learn French' })).toEqual(['learn-french']);
      expect(ids({ text: 'clases de japonés' })).toEqual(['learn-japanese']);
      expect(ids({ text: 'comida francesa' })).not.toContain('visit-paris');
      // And the country is not the language.
      expect(ids({ text: 'Japón' })).toEqual(['visit-tokyo']);
    });

    it('keeps a place the text is headed to next to the activity', () => {
      expect(ids({ text: 'I want to learn French before Paris' })).toEqual(['learn-french', 'visit-paris']);
      expect(ids({ text: 'visit Buenos Aires and learn tango' })).toEqual(expect.arrayContaining(['visit-buenos-aires', 'dance-tango']));
      expect(ids({ text: 'save money for Paris' }).slice(0, 2)).toEqual(['save-money-every-month', 'visit-paris']);
      expect(ids({ text: 'ahorrar para viajar a Japón' })).toContain('visit-tokyo');
      expect(ids({ text: 'solo trip to Paris' })).toEqual(['solo-trip', 'visit-paris']);
      // Talk of travelling is not another activity: the place stays.
      expect(ids({ text: 'solo trip in Thailand' })).toEqual(['solo-trip', 'visit-thailand']);
      // But "a" before a place is not always "to".
      expect(ids({ text: 'join a Mendoza running club' })).not.toContain('hike-aconcagua');
    });

    it('holds across the signals of one link', () => {
      expect(ids({ url: YT, title: 'Clases de tango para principiantes', description: 'En Mendoza, todos los martes.' })).not.toContain('hike-aconcagua');
      expect(ids({ url: 'https://www.instagram.com/yoga.barcelona/' })).toEqual(['practice-yoga']);
      expect(ids({ url: REEL, title: 'Tango en Buenos Aires: milonga night' })).toEqual(['dance-tango', 'go-to-a-milonga']);
    });
  });

  it('does not count a title that is only the URL read back', () => {
    const n = normalizeUrl('https://www.instagram.com/tangoclasses_ba/reel/C8xYz12abCd/')!;
    const card = plainCard(n);
    expect(guessGoals({ url: n.url, title: card.title, author: card.author }).confidence).toBe('medium');
    const slug = 'https://example.com/blog/how-to-save-your-first-10000/';
    expect(guessGoals({ url: slug, title: plainCard(normalizeUrl(slug)!).title })).toEqual(guessGoals({ url: slug }));
  });

  it('is deterministic', () => {
    const input = { url: REEL, title: 'Tango en Buenos Aires: milonga night' };
    expect(guessGoals(input)).toEqual(guessGoals(input));
  });
});

describe('what the board shows', () => {
  it('maps only real taxonomy goals onto demo goals', () => {
    for (const [id, demo] of Object.entries(TAXONOMY_TO_DEMO)) {
      expect(byId(id)).toBeDefined();
      expect(getGoal(demo).id).toBe(demo);
    }
  });

  it('never shows a goal the demo has no art for as another goal', () => {
    expect(demoPick([{ goalId: 'learn-guitar', weight: 1.2 }])).toEqual({ goalIds: [], unmapped: 'learn-guitar' });
    // A much weaker runner-up does not stand in for it.
    expect(demoPick([{ goalId: 'learn-guitar', weight: 1.2 }, { goalId: 'read-24-books', weight: 0.6 }]).goalIds).toEqual([]);
    expect(demoPick([{ goalId: 'visit-buenos-aires', weight: 1 }, { goalId: 'dance-tango', weight: 0.9 }])).toEqual({ goalIds: ['tango'], unmapped: 'visit-buenos-aires' });
    expect(demoPick([{ goalId: 'dance-tango', weight: 1 }, { goalId: 'go-to-a-milonga', weight: 0.9 }, { goalId: 'learn-bandoneon', weight: 0.7 }]).goalIds).toEqual(['tango', 'bando']);
    expect(demoPick([])).toEqual({ goalIds: [] });
  });

  it.each<[string, string[]]>([
    ['I want to feel strong and run 10k without stopping', ['run']],
    ['I want to learn French before Paris', ['french', 'paris']],
    ['meditar 10 minutos cada mañana', ['calm']],
    ['training for my first marathon', ['run']],
    ['quiero leer más libros', ['read']],
    ['clases de cerámica', ['pottery']],
  ])('text drop "%s" lands on the right demo goals', (text, goalIds) => {
    const guess = toIntentGuess(guessGoals({ text }));
    expect(guess.goalIds).toEqual(goalIds);
    expect(guess.confidence).not.toBe('low');
    for (const id of guess.goalIds) expect(getGoal(id).id).toBe(id);
  });

  it('says so when the goal is understood but has no demo cards', () => {
    const guess = toIntentGuess(guessGoals({ text: 'quiero aprender guitarra' }));
    expect(guess).toEqual({ goalIds: [], confidence: 'low', note: 'Reads as “Learn guitar”. No demo cards for that goal yet.' });
  });

  it('gives the link drop its chips through IntentService', async () => {
    const sample = await mockIntent.chipsForDrop({ kind: 'link', url: 'https://www.instagram.com/reel/C9tAnGo2027/', provider: 'instagram', title: 'Couple dancing tango at a milonga, live bandoneon' });
    expect(sample.band).toBe('high');
    expect(demoPick(sample.chips.map((c) => ({ goalId: c.goalId, weight: c.confidence }))).goalIds).toEqual(['tango', 'bando']);
    expect(sample.note).toContain('Dance tango');

    const bare = await mockIntent.chipsForDrop({ kind: 'link', url: REEL, provider: 'instagram' });
    expect(bare).toMatchObject({ chips: [], band: 'low', question: 'What do you want from this?' });

    const handle = await mockIntent.chipsForDrop({ kind: 'link', url: REEL, provider: 'instagram', author: '@tangoclasses_ba' });
    expect(handle.chips[0].goalId).toBe('dance-tango');
    expect(handle.band).toBe('medium');
  });

  it('reads photo labels and voice transcripts as text', () => {
    expect(guessInputFor({ kind: 'photo', image: { uri: 'x' }, labels: ['Eiffel Tower', 'Paris'] })).toEqual({ text: 'Eiffel Tower, Paris' });
    expect(guessGoals(guessInputFor({ kind: 'voice', transcript: 'Something calm in the mornings, maybe meditation' })).goals[0].goalId).toBe('meditate-every-morning');
  });

  it('backs the old AiService with the same guesser', async () => {
    jest.useFakeTimers();
    const link = mockAi.guessFromLink(REEL);
    const titled = mockAi.guessFromLink(REEL, { title: 'Tango en Buenos Aires: milonga night' });
    const text = mockAi.guessFromText('cook dinner at home more often');
    await jest.runAllTimersAsync();
    jest.useRealTimers();
    expect(await link).toMatchObject({ goalIds: [], confidence: 'low' });
    expect((await titled).goalIds).toEqual(['tango']);
    expect(await text).toMatchObject({ goalIds: ['cook'], confidence: 'high' });
  });
});
