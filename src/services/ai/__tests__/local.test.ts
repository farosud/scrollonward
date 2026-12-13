import { byId } from '@/src/data/taxonomy';
import { tipsFor } from '@/src/services/content/catalog/text';
import { resolveGoal } from '@/src/services/content/goals';
import { guessGoals } from '@/src/services/intent/guess';

import { MAX_TIPS, createLocalAiService, localGuess } from '../local';
import { bandOf } from '../types';

const ai = createLocalAiService();

describe('local guessGoals', () => {
  it('is the scorer, in the AI result shape', async () => {
    const text = 'I want to feel strong and run 10k without stopping';
    const result = await ai.guessGoals({ kind: 'text', text, locale: 'en' });
    const scorer = guessGoals({ text });
    expect(result.source).toBe('local');
    expect(result.band).toBe(scorer.confidence);
    expect(result.note).toBe(scorer.note);
    expect(result.local).toEqual(scorer);
    expect(result.goals.map((g) => (g.kind === 'taxonomy' ? g.goalId : g.label))).toEqual(scorer.goals.map((g) => g.goalId));
    expect(result.goals[0]).toMatchObject({ kind: 'taxonomy', goalId: 'run-10k' });
    expect(result.goals.length).toBeLessThanOrEqual(3);
    for (const goal of result.goals) {
      expect(goal.kind).toBe('taxonomy');
      if (goal.kind === 'taxonomy') expect(byId(goal.goalId)).toBeDefined();
      expect(goal.confidence).toBeGreaterThanOrEqual(0);
      expect(goal.confidence).toBeLessThanOrEqual(1);
      expect(goal.reason).not.toBe('');
    }
  });

  it('reads every kind of drop', () => {
    expect(localGuess({ kind: 'voice', transcript: 'Something calm in the mornings, maybe meditation' }).goals[0]).toMatchObject({ goalId: 'meditate-every-morning' });
    expect(localGuess({ kind: 'photo', caption: 'Eiffel Tower, Paris, travel' }).goals[0]).toMatchObject({ goalId: 'visit-paris' });
    expect(localGuess({ kind: 'link', url: 'https://www.youtube.com/watch?v=abc', title: 'Tango para principiantes: el abrazo', locale: 'es' }).goals[0]).toMatchObject({ goalId: 'dance-tango' });
    // The same fields give the same answer as the scorer called directly.
    const link = { url: 'https://example.com/x', title: 'Learn guitar chords', description: 'First lesson', author: 'Guitar School', handle: '@guitar' };
    expect(localGuess({ kind: 'link', ...link }).local).toEqual(guessGoals(link));
  });

  it('has no goal and no default when there is nothing to go on', async () => {
    const result = await ai.guessGoals({ kind: 'text', text: 'zzzz qqqq' });
    expect(result).toMatchObject({ goals: [], source: 'local', band: 'low' });
    expect(result.note).toBeTruthy();
  });
});

describe('local copy and tips', () => {
  it('gives the tips the catalog already has, n of them', async () => {
    const three = await ai.generateTips({ id: 'dance-tango', name: 'Dance tango' }, 3);
    expect(three.source).toBe('mock');
    expect(three.tips).toEqual(tipsFor(resolveGoal('dance-tango')).slice(0, 3).map((t) => ({ title: t.title, body: t.detail })));
    // A goal with no catalog gets the templates, written for it.
    const generic = await ai.generateTips({ name: 'Learn the ukulele' }, 4);
    expect(generic.tips).toHaveLength(4);
    expect(generic.tips.map((t) => t.body).join(' ')).toMatch(/ukulele/i);
    // Never more than the limit, never fewer than one.
    expect((await ai.generateTips({ name: 'Dance tango' }, 99)).tips).toHaveLength(MAX_TIPS);
    expect((await ai.generateTips({ name: 'Dance tango' }, 0)).tips).toHaveLength(1);
  });

  it('keeps the card copy it was given, and fills a missing body from the catalog', async () => {
    const kept = await ai.writeFeedText({ id: 'run-10k', name: 'Run a 10k' }, { type: 'recap', title: 'Your week so far', body: 'Run a 10k is getting closer.' });
    expect(kept).toEqual({ title: 'Your week so far', body: 'Run a 10k is getting closer.', source: 'mock' });
    const filled = await ai.writeFeedText({ id: 'run-10k', name: 'Run a 10k' }, { type: 'tidbit', title: '' });
    expect(filled.source).toBe('mock');
    expect(filled.title).toBe('Did you know?');
    expect(filled.body.length).toBeGreaterThan(10);
  });

  it('does not offer a peek: that is how the feed knows AI is off', () => {
    expect(ai.peek).toBeUndefined();
  });
});

describe('bandOf', () => {
  it('turns confidences into the three bands', () => {
    expect(bandOf([])).toBe('low');
    expect(bandOf([{ confidence: 0.92 }])).toBe('high');
    expect(bandOf([{ confidence: 0.92 }, { confidence: 0.4 }])).toBe('high');
    // A runner-up close behind makes it a choice, not a certainty.
    expect(bandOf([{ confidence: 0.92 }, { confidence: 0.85 }])).toBe('medium');
    expect(bandOf([{ confidence: 0.6 }])).toBe('medium');
    expect(bandOf([{ confidence: 0.3 }])).toBe('low');
  });
});
