import { lookupOf, mapGoals } from '../mapping';
import { parseModelOutput } from '../normalize';
import { LIMITS, cleanText, clip, modelSchema, validateRequest, validateResponse, type AiRequest } from '../schema';

const TAXONOMY = [
  { id: 'dance-tango', name: 'Dance tango', area: 'dance' },
  { id: 'run-10k', name: 'Run a 10k', area: 'fitness' },
  { id: 'learn-french', name: 'Learn French', area: 'languages' },
  { id: 'learn-guitar', name: 'Learn guitar', area: 'music' },
];
const lookup = lookupOf(TAXONOMY);

const value = <T>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(`expected ok, got: ${r.error}`);
  return r.value;
};
const error = (r: { ok: boolean; error?: string }): string => {
  expect(r.ok).toBe(false);
  return r.error ?? '';
};

describe('validateRequest', () => {
  it('accepts each op and returns it cleaned', () => {
    expect(value(validateRequest({ op: 'guessGoals', locale: 'es', input: { kind: 'text', text: '  Quiero   bailar\ttango \n' } }))).toEqual({
      op: 'guessGoals',
      locale: 'es',
      input: { kind: 'text', text: 'Quiero bailar tango' },
    });
    expect(
      value(validateRequest({ op: 'guessGoals', input: { kind: 'link', url: ' https://www.youtube.com/watch?v=abc ', title: 'Tango basics', description: '', author: null, extra: 'dropped' }, junk: 1 })),
    ).toEqual({ op: 'guessGoals', locale: 'en', input: { kind: 'link', url: 'https://www.youtube.com/watch?v=abc', title: 'Tango basics' } });
    expect(value(validateRequest({ op: 'guessGoals', input: { kind: 'voice', transcript: 'something calm' } }))).toMatchObject({ input: { kind: 'voice', transcript: 'something calm' } });
    expect(value(validateRequest({ op: 'guessGoals', input: { kind: 'photo', caption: 'Eiffel Tower' } }))).toMatchObject({ input: { kind: 'photo', caption: 'Eiffel Tower' } });
    expect(value(validateRequest({ op: 'writeFeedText', locale: 'en', goal: { id: 'run-10k', name: 'Run a 10k' }, item: { type: 'recap', title: 'Your week so far', body: 'Closer.' } }))).toEqual({
      op: 'writeFeedText',
      locale: 'en',
      goal: { id: 'run-10k', name: 'Run a 10k' },
      item: { type: 'recap', title: 'Your week so far', body: 'Closer.' },
    });
    expect(value(validateRequest({ op: 'generateTips', goal: { name: 'Learn the ukulele' }, n: 6 }))).toEqual({ op: 'generateTips', locale: 'en', goal: { name: 'Learn the ukulele' }, n: 6 });
  });

  it('rejects anything that is not one of the three ops', () => {
    for (const body of [null, 'guessGoals', [], 42, {}, { op: 'deleteEverything' }, { op: 7 }, { op: 'guessgoals', input: { kind: 'text', text: 'x' } }]) {
      error(validateRequest(body));
    }
    expect(error(validateRequest({ op: 'summarize' }))).toBe('unknown op');
  });

  it('rejects bad guessGoals input', () => {
    const bad = (input: unknown, locale?: unknown) => error(validateRequest({ op: 'guessGoals', locale, input }));
    bad(undefined);
    bad('I want to run');
    bad({ kind: 'video', url: 'https://x.com' });
    bad({ kind: 'text' });
    bad({ kind: 'text', text: '   ' });
    bad({ kind: 'text', text: 42 });
    bad({ kind: 'voice', text: 'wrong field' });
    bad({ kind: 'link', url: 'javascript:alert(1)' });
    bad({ kind: 'link', url: 'ftp://example.com/file' });
    bad({ kind: 'link', url: 'https://example.com/a b' });
    bad({ kind: 'link', title: 'no url' });
    bad({ kind: 'link', url: 'https://example.com', title: { nested: true } });
    bad({ kind: 'text', text: 'hola' }, 'fr');
  });

  it('enforces the size limits', () => {
    const text = (n: number) => validateRequest({ op: 'guessGoals', input: { kind: 'text', text: 'a'.repeat(n) } });
    expect(text(LIMITS.text).ok).toBe(true);
    expect(error(text(LIMITS.text + 1))).toMatch(/too long/);
    expect(error(validateRequest({ op: 'guessGoals', input: { kind: 'link', url: `https://example.com/${'a'.repeat(LIMITS.url)}` } }))).toMatch(/too long/);
    expect(error(validateRequest({ op: 'guessGoals', input: { kind: 'link', url: 'https://example.com', title: 't'.repeat(LIMITS.title + 1) } }))).toMatch(/too long/);
    // A wall of whitespace is refused, not cleaned down to nothing and accepted.
    expect(error(validateRequest({ op: 'guessGoals', input: { kind: 'text', text: ' '.repeat(LIMITS.text * 5) } }))).toMatch(/too long/);
    expect(error(validateRequest({ op: 'generateTips', goal: { name: 'g'.repeat(LIMITS.goalName + 1) }, n: 3 }))).toMatch(/too long/);
  });

  it('rejects bad writeFeedText and generateTips requests', () => {
    const goal = { id: 'run-10k', name: 'Run a 10k' };
    const item = { type: 'recap', title: 'Your week' };
    error(validateRequest({ op: 'writeFeedText', goal }));
    error(validateRequest({ op: 'writeFeedText', item }));
    error(validateRequest({ op: 'writeFeedText', goal: { id: 'Run 10k!', name: 'Run' }, item }));
    error(validateRequest({ op: 'writeFeedText', goal: { id: 'run-10k' }, item }));
    error(validateRequest({ op: 'writeFeedText', goal, item: { type: 'RECAP <b>', title: 'x' } }));
    error(validateRequest({ op: 'writeFeedText', goal, item: { type: 'recap' } }));
    for (const n of [0, 7, 2.5, '3', undefined, NaN, -1]) error(validateRequest({ op: 'generateTips', goal, n }));
    error(validateRequest({ op: 'generateTips', goal: 'run', n: 3 }));
  });
});

describe('validateResponse', () => {
  it('accepts a good response for each op', () => {
    const goals = [
      { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.9, reason: 'The title says tango.' },
      { kind: 'custom', label: 'Learn the ukulele', confidence: 0.4, reason: '' },
    ];
    expect(value(validateResponse('guessGoals', { op: 'guessGoals', goals }))).toEqual({ op: 'guessGoals', goals });
    expect(value(validateResponse('guessGoals', { goals: [] }))).toEqual({ op: 'guessGoals', goals: [] });
    expect(value(validateResponse('writeFeedText', { title: ' One small step ', body: 'Lace up and walk for ten minutes.', extra: 1 }))).toEqual({
      op: 'writeFeedText',
      title: 'One small step',
      body: 'Lace up and walk for ten minutes.',
    });
    const tips = [{ title: 'Start small', body: 'Ten minutes today.' }];
    expect(value(validateResponse('generateTips', { op: 'generateTips', tips }))).toEqual({ op: 'generateTips', tips });
  });

  it('rejects bad guessGoals responses', () => {
    const goal = { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.9, reason: 'ok' };
    const bad = (data: unknown) => error(validateResponse('guessGoals', data));
    bad(null);
    bad('{"goals":[]}');
    bad({});
    bad({ goals: 'none' });
    bad({ goals: [goal, goal, goal, goal] });
    bad({ goals: [{ ...goal, kind: 'other' }] });
    bad({ goals: [{ ...goal, goalId: 'Dance Tango' }] });
    bad({ goals: [{ ...goal, goalId: 42 }] });
    bad({ goals: [{ ...goal, confidence: '0.9' }] });
    bad({ goals: [{ ...goal, confidence: 1.2 }] });
    bad({ goals: [{ ...goal, confidence: -0.1 }] });
    bad({ goals: [{ ...goal, confidence: NaN }] });
    bad({ goals: [{ ...goal, reason: 7 }] });
    bad({ goals: [{ ...goal, reason: 'r'.repeat(LIMITS.reason + 1) }] });
    bad({ goals: [{ kind: 'custom', label: '', confidence: 0.5, reason: '' }] });
    bad({ goals: [{ kind: 'custom', label: 'l'.repeat(LIMITS.label + 1), confidence: 0.5, reason: '' }] });
    bad({ goals: [{ kind: 'custom', label: 'see https://evil.example', confidence: 0.5, reason: '' }] });
    bad({ op: 'generateTips', goals: [] });
  });

  it('rejects bad writeFeedText and generateTips responses', () => {
    const copy = (data: unknown) => error(validateResponse('writeFeedText', data));
    copy({ title: 'Only a title' });
    copy({ title: '', body: 'x' });
    copy({ title: 'x', body: '   ' });
    copy({ title: 't'.repeat(LIMITS.copyTitle + 1), body: 'x' });
    copy({ title: 'x', body: 'b'.repeat(LIMITS.copyBody + 1) });
    copy({ title: 'x', body: 'Read more at www.example.com' });
    copy({ title: ['x'], body: 'x' });
    const tips = (data: unknown) => error(validateResponse('generateTips', data));
    const tip = { title: 'Start small', body: 'Ten minutes today.' };
    tips({ tips: [] });
    tips({ tips: 'Start small' });
    tips({ tips: Array.from({ length: LIMITS.maxTips + 1 }, () => tip) });
    tips({ tips: [tip, { title: 'No body' }] });
    tips({ tips: [tip, 'a string'] });
    tips({ tips: [{ ...tip, body: 'b'.repeat(LIMITS.tipBody + 1) }] });
  });
});

describe('mapGoals', () => {
  it('keeps a known id and turns an unknown one into a custom goal, or drops it', () => {
    const out = mapGoals(
      [
        { kind: 'taxonomy', goalId: 'dance-tango', label: '', confidence: 0.9, reason: 'tango' },
        { kind: 'taxonomy', goalId: 'learn-ukulele', label: '', confidence: 0.6, reason: 'ukulele' },
        { kind: 'taxonomy', goalId: 'Not A Slug!', label: '', confidence: 0.5, reason: '' },
      ],
      lookup,
    );
    expect(out).toEqual([
      { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.9, reason: 'tango' },
      // An id the taxonomy does not have is never passed on as an id.
      { kind: 'custom', label: 'Learn ukulele', confidence: 0.6, reason: 'ukulele' },
    ]);
  });

  it('gives at most three goals, best first', () => {
    const out = mapGoals(
      [
        { goalId: 'run-10k', confidence: 0.3 },
        { goalId: 'dance-tango', confidence: 0.9 },
        { goalId: 'learn-french', confidence: 0.5 },
        { goalId: 'learn-guitar', confidence: 0.7 },
      ],
      lookup,
    );
    expect(out.map((g) => (g.kind === 'taxonomy' ? g.goalId : g.label))).toEqual(['dance-tango', 'learn-guitar', 'learn-french']);
  });

  it('clamps confidence to 0..1', () => {
    const out = mapGoals(
      [
        { goalId: 'dance-tango', confidence: 7 },
        { goalId: 'run-10k', confidence: -3 },
        { goalId: 'learn-french', confidence: NaN },
      ],
      lookup,
    );
    expect(out.map((g) => g.confidence)).toEqual([1, 0, 0]);
  });

  it('dedupes ids and labels, keeping the more confident one', () => {
    const out = mapGoals(
      [
        { goalId: 'dance-tango', confidence: 0.5, reason: 'second' },
        { goalId: ' Dance-Tango ', confidence: 0.8, reason: 'first' },
        { kind: 'custom', label: 'Learn the ukulele', confidence: 0.4 },
        { kind: 'custom', label: 'learn the UKULELE.', confidence: 0.3 },
      ],
      lookup,
    );
    expect(out).toEqual([
      { kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.8, reason: 'first' },
      { kind: 'custom', label: 'Learn the ukulele', confidence: 0.4, reason: '' },
    ]);
  });

  it('reads a custom goal named like a taxonomy goal as that goal', () => {
    expect(mapGoals([{ kind: 'custom', label: 'learn french', confidence: 0.7 }], lookup)).toEqual([{ kind: 'taxonomy', goalId: 'learn-french', confidence: 0.7, reason: '' }]);
    // And the same goal is then not listed twice.
    expect(mapGoals([{ goalId: 'learn-french', confidence: 0.9 }, { kind: 'custom', label: 'Learn French', confidence: 0.7 }], lookup)).toHaveLength(1);
  });

  it('drops custom goals with no usable name, and cuts long reasons', () => {
    const out = mapGoals(
      [
        { kind: 'custom', label: '', confidence: 0.9 },
        { kind: 'custom', label: 'x'.repeat(LIMITS.label + 5), confidence: 0.9 },
        { kind: 'custom', label: 'visit https://evil.example now', confidence: 0.9 },
        { kind: 'custom', label: '12345', confidence: 0.9 },
        { goalId: 'run-10k', confidence: 0.5, reason: 'word '.repeat(60) },
      ],
      lookup,
    );
    expect(out).toHaveLength(1);
    expect(out[0].reason.length).toBeLessThanOrEqual(LIMITS.reason);
    expect(out[0].reason.endsWith('…')).toBe(true);
  });
});

describe('parseModelOutput', () => {
  const guess: AiRequest = { op: 'guessGoals', locale: 'en', input: { kind: 'text', text: 'tango' } };
  const copy: AiRequest = { op: 'writeFeedText', locale: 'en', goal: { name: 'Run a 10k' }, item: { type: 'recap', title: 'Your week' } };
  const tips: AiRequest = { op: 'generateTips', locale: 'en', goal: { name: 'Run a 10k' }, n: 2 };
  const tip = (n: number) => ({ title: `Tip ${n}`, body: 'Small and kind.' });

  it('normalises goals against the taxonomy', () => {
    const parsed = parseModelOutput(
      guess,
      {
        goals: [
          { kind: 'taxonomy', goalId: 'dance-tango', label: '', confidence: 1.4, reason: 'It says tango.' },
          { kind: 'taxonomy', goalId: 'made-up-id', label: '', confidence: 0.5, reason: '' },
          { kind: 'custom', goalId: '', label: 'Learn the ukulele', confidence: 0.3, reason: '' },
        ],
      },
      lookup,
    );
    expect(parsed).toEqual({
      ok: true,
      value: {
        op: 'guessGoals',
        goals: [
          { kind: 'taxonomy', goalId: 'dance-tango', confidence: 1, reason: 'It says tango.' },
          { kind: 'custom', label: 'Made up id', confidence: 0.5, reason: '' },
          { kind: 'custom', label: 'Learn the ukulele', confidence: 0.3, reason: '' },
        ],
      },
    });
    expect(parseModelOutput(guess, { goals: [] }, lookup)).toEqual({ ok: true, value: { op: 'guessGoals', goals: [] } });
  });

  it('refuses output that is not what the schema asks for', () => {
    const bad = (req: AiRequest, raw: unknown) => expect(parseModelOutput(req, raw, lookup)).toMatchObject({ ok: false, error: 'bad_model_output' });
    bad(guess, null);
    bad(guess, []);
    bad(guess, { goals: 'dance-tango' });
    bad(guess, { goals: ['dance-tango'] });
    bad(guess, { goals: [{ kind: 'taxonomy', goalId: 'dance-tango', confidence: 'high' }] });
    bad(guess, { goals: [{ kind: 'goal', goalId: 'dance-tango', confidence: 0.9 }] });
    bad(guess, { goals: [{ kind: 'taxonomy', goalId: { id: 'dance-tango' }, confidence: 0.9 }] });
    bad(guess, { goals: Array.from({ length: 11 }, () => ({ kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.9 })) });
    bad(copy, { title: 'No safe flag', body: 'x' });
    bad(copy, { safe: true, title: '', body: 'x' });
    bad(copy, { safe: true, title: 't'.repeat(LIMITS.copyTitle + 1), body: 'x' });
    bad(copy, { safe: true, title: 'x', body: 'Visit https://evil.example' });
    bad(tips, { safe: true, tips: [tip(1)] });
    bad(tips, { safe: true, tips: [tip(1), tip(1)] });
    bad(tips, { safe: true, tips: [tip(1), { title: 'No body' }] });
    bad(tips, { safe: true });
  });

  it('accepts good copy and tips, and never more tips than asked', () => {
    expect(parseModelOutput(copy, { safe: true, title: 'One more easy run', body: 'Ten minutes counts.' }, lookup)).toEqual({
      ok: true,
      value: { op: 'writeFeedText', title: 'One more easy run', body: 'Ten minutes counts.' },
    });
    expect(parseModelOutput(tips, { safe: true, tips: [tip(1), tip(2), tip(3)] }, lookup)).toEqual({ ok: true, value: { op: 'generateTips', tips: [tip(1), tip(2)] } });
  });

  it('reports the model refusing an unsafe goal as blocked', () => {
    expect(parseModelOutput(copy, { safe: false, title: '', body: '' }, lookup)).toMatchObject({ ok: false, error: 'blocked' });
    expect(parseModelOutput(tips, { safe: false, tips: [] }, lookup)).toMatchObject({ ok: false, error: 'blocked' });
  });
});

describe('text helpers and model schemas', () => {
  it('cleans and clips', () => {
    expect(cleanText(' a\u0000b​ \n c ')).toBe('a b c');
    expect(clip('short', 10)).toBe('short');
    expect(clip('one two three four five', 14)).toBe('one two three…');
    expect(clip('x'.repeat(50), 10)).toHaveLength(10);
  });

  it('gives each op a strict object schema', () => {
    const guess = modelSchema({ op: 'guessGoals', locale: 'en', input: { kind: 'text', text: 'x' } }) as { properties: { goals: { maxItems: number; items: { required: string[] } } }; required: string[] };
    expect(guess.required).toEqual(['goals']);
    expect(guess.properties.goals.maxItems).toBe(3);
    expect(guess.properties.goals.items.required).toEqual(['kind', 'goalId', 'label', 'confidence', 'reason']);
    const copy = modelSchema({ op: 'writeFeedText', locale: 'en', goal: { name: 'g' }, item: { type: 'recap', title: 't' } }) as { required: string[] };
    expect(copy.required).toEqual(['safe', 'title', 'body']);
    const tips = modelSchema({ op: 'generateTips', locale: 'en', goal: { name: 'g' }, n: 4 }) as { properties: { tips: { maxItems: number } }; required: string[] };
    expect(tips.required).toEqual(['safe', 'tips']);
    expect(tips.properties.tips.maxItems).toBe(4);
  });
});
