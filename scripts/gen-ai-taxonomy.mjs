#!/usr/bin/env node
/**
 * Writes supabase/functions/ai/taxonomy.generated.ts: the compact goal list
 * ({ id, name, area }) the `ai` Edge Function ships, since a deployed function
 * cannot import from src/.
 *
 *   npm run gen:ai-taxonomy
 *
 * The taxonomy is TypeScript with "@/" path aliases, which plain Node cannot
 * load. Jest already can, so this runs the sync test in "write" mode; the same
 * test, run normally, fails when the checked-in file is out of date.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jest = join(root, 'node_modules', 'jest', 'bin', 'jest.js');
const test = join('supabase', 'functions', 'ai', '__tests__', 'taxonomy-sync.test.ts');

const run = spawnSync(process.execPath, [jest, test, '--silent'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, GEN_AI_TAXONOMY: '1' },
});

if (run.status === 0) console.log('Wrote supabase/functions/ai/taxonomy.generated.ts');
process.exit(run.status ?? 1);
