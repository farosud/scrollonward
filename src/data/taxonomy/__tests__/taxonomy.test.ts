import { GOAL_AREAS } from '@/src/domain';

import { TAXONOMY, byArea, byId, match, search } from '..';

describe('taxonomy', () => {
  it('has about 400 goals with unique slug ids', () => {
    expect(TAXONOMY.length).toBeGreaterThanOrEqual(380);
    const ids = TAXONOMY.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('gives every goal both names, an area and keywords', () => {
    for (const g of TAXONOMY) {
      expect(g.name.trim()).not.toBe('');
      expect(g.nameEs.trim()).not.toBe('');
      expect(GOAL_AREAS).toContain(g.area);
      expect(g.keywords.length).toBeGreaterThan(0);
    }
    for (const area of GOAL_AREAS) expect(byArea(area).length).toBeGreaterThan(5);
  });

  it('looks goals up by id', () => {
    expect(byId('dance-tango')?.nameEs).toBe('Bailar tango');
    expect(byId('nope')).toBeUndefined();
  });

  it('searches in English and Spanish, with typos and prefixes', () => {
    expect(search('tango')[0].id).toBe('dance-tango');
    expect(search('bailar tango')[0].id).toBe('dance-tango');
    expect(search('guitarra')[0].id).toBe('learn-guitar');
    expect(search('medittion').map((g) => g.id)).toContain('meditate-every-morning');
    expect(search('potte').map((g) => g.id)).toContain('pottery-class');
    expect(search('')).toEqual([]);
  });

  it('matches free text, titles and URLs', () => {
    expect(match('tango')[0].goal.id).toBe('dance-tango');
    expect(match('I want to feel strong and run 10k without stopping')[0].goal.id).toBe('run-10k');
    expect(match('Quiero aprender francés para viajar')[0].goal.id).toBe('learn-french');
    expect(match('Something calm in the mornings, maybe meditation')[0].goal.id).toBe('meditate-every-morning');
    expect(match('Eiffel Tower, Paris, travel')[0].goal.id).toBe('visit-paris');
    expect(match('https://www.youtube.com/watch?v=abc · Tango para principiantes: el abrazo')[0].goal.id).toBe('dance-tango');
    expect(match('zzzz qqqq')).toEqual([]);
    const [top] = match('learn to dance tango');
    expect(top.confidence).toBeGreaterThan(0.5);
    expect(top.confidence).toBeLessThanOrEqual(1);
  });
});
