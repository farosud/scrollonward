import type { GoalArea } from '@/src/domain';

/**
 * One goal in the seed, kept on one line so the list reads like a table:
 * id, English name, Spanish name, comma separated keywords (English and
 * Spanish, lowercase), and 'L' when the goal has a local side.
 */
export type SeedRow = [id: string, name: string, nameEs: string, keywords: string, local?: 'L'];

export type SeedArea = { area: GoalArea; rows: SeedRow[] };

/** Parses the compact form: one goal per line, `id|name|nameEs|keywords|L`. */
export function rows(text: string): SeedRow[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [id, name, nameEs, keywords = '', local] = l.split('|').map((p) => p.trim());
      return (local === 'L' ? [id, name, nameEs, keywords, 'L'] : [id, name, nameEs, keywords]) as SeedRow;
    });
}
