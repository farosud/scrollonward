/**
 * A small Deno smoke test: that the pure modules load under Deno (explicit
 * .ts imports, no Node-only API) and agree on the basics.
 *
 *   deno test supabase/functions/ai/logic.deno.test.ts
 *
 * NOT RUN where this was written (no Deno there). The jest tests in
 * __tests__/ cover the same modules in depth and are the ones CI runs.
 * Excluded from the repo's tsc, eslint and jest.
 */
import { DEFAULT_MODEL, buildGeminiRequest } from './gemini.ts';
import { lookupOf, mapGoals } from './mapping.ts';
import { buildPrompt } from './prompts.ts';
import { validateRequest } from './schema.ts';
import { AI_TAXONOMY } from './taxonomy.generated.ts';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test('a request is validated and becomes a prompt for the pinned model', () => {
  const checked = validateRequest({ op: 'guessGoals', locale: 'en', input: { kind: 'text', text: 'I want to dance tango' } });
  assert(checked.ok, 'the request should be valid');
  const { url, init } = buildGeminiRequest('test-key', DEFAULT_MODEL, buildPrompt(checked.value, AI_TAXONOMY));
  assert(url.endsWith(`/models/${DEFAULT_MODEL}:generateContent`), 'wrong endpoint');
  assert(!url.includes('test-key'), 'the key must not be in the URL');
  assert(JSON.parse(init.body).generationConfig.thinkingConfig.thinkingLevel === 'low', 'thinking level should be low');
});

Deno.test('goal ids are held against the generated taxonomy', () => {
  const goals = mapGoals(
    [
      { goalId: 'dance-tango', confidence: 0.9 },
      { goalId: 'not-a-real-goal', confidence: 0.5 },
    ],
    lookupOf(AI_TAXONOMY),
  );
  assert(goals.length === 2, 'two goals expected');
  assert(goals[0].kind === 'taxonomy' && goals[0].goalId === 'dance-tango', 'the known id is kept');
  assert(goals[1].kind === 'custom', 'the unknown id becomes a custom goal');
});

Deno.test('anything but the three ops is refused', () => {
  assert(!validateRequest({ op: 'chat' }).ok, 'an unknown op must be refused');
});
