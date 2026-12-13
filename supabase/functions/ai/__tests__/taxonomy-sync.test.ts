/**
 * The function cannot import from src/ once deployed, so it carries its own
 * copy of the goal list: taxonomy.generated.ts. This test is both the check
 * that the copy is current and, when GEN_AI_TAXONOMY is set, the generator
 * that writes it (`npm run gen:ai-taxonomy`): the taxonomy is TypeScript with
 * path aliases, and jest is the one place that already loads it as it is.
 */
import { TAXONOMY } from '@/src/data/taxonomy';

// The repo's tsconfig has no Node types (it is an app): the little of Node this test needs is typed here.
type NodeFs = { readFileSync(file: string, encoding: 'utf8'): string; writeFileSync(file: string, data: string): void; existsSync(file: string): boolean };
const fs = jest.requireActual<NodeFs>('fs');
const path = jest.requireActual<{ join(...parts: string[]): string }>('path');
declare const __dirname: string;

const FILE = path.join(__dirname, '..', 'taxonomy.generated.ts');

function render(): string {
  const rows = TAXONOMY.map((g) => `  { id: ${JSON.stringify(g.id)}, name: ${JSON.stringify(g.name)}, area: ${JSON.stringify(g.area)} },`);
  return `/**
 * GENERATED from src/data/taxonomy by \`npm run gen:ai-taxonomy\`. Do not edit by hand.
 *
 * The goals the model may pick from, and the ids the function accepts back.
 * A jest test (__tests__/taxonomy-sync.test.ts) fails when this file and the
 * app's taxonomy differ: run the generator and commit the result.
 */
export type AiTaxonomyGoal = { id: string; name: string; area: string };

export const AI_TAXONOMY: readonly AiTaxonomyGoal[] = [
${rows.join('\n')}
];
`;
}

describe('taxonomy.generated.ts', () => {
  if (process.env.GEN_AI_TAXONOMY) {
    it('is written from src/data/taxonomy', () => {
      fs.writeFileSync(FILE, render());
      expect(fs.readFileSync(FILE, 'utf8')).toBe(render());
    });
    return;
  }

  it('is in sync with src/data/taxonomy (if not: npm run gen:ai-taxonomy)', () => {
    expect(fs.existsSync(FILE)).toBe(true);
    // Byte for byte, so a hand edit or a stale copy both show up.
    expect(fs.readFileSync(FILE, 'utf8')).toBe(render());
  });

  it('holds every goal, in order, with the id, name and area the app has', () => {
    const { AI_TAXONOMY } = jest.requireActual<typeof import('../taxonomy.generated')>('../taxonomy.generated');
    expect(AI_TAXONOMY).toEqual(TAXONOMY.map(({ id, name, area }) => ({ id, name, area })));
    expect(AI_TAXONOMY.length).toBeGreaterThanOrEqual(380);
    expect(new Set(AI_TAXONOMY.map((g) => g.id)).size).toBe(AI_TAXONOMY.length);
  });
});
