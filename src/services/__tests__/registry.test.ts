/** Which AI implementation the registry picks, and when a Supabase client exists at all. No network. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { localGuess } from '../ai/local';
import type { AiGoalService } from '../ai/types';
import { getServices, resetServices, setServices } from '../registry';
import { getSupabase, setSupabaseForTests } from '../supabase/client';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

const created = createClient as unknown as jest.Mock;
const ENV = ['EXPO_PUBLIC_AI_ENABLED', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'] as const;
const saved: Record<string, string | undefined> = {};
const TEXT = { kind: 'text', text: 'I want to feel strong and run 10k without stopping' } as const;

/** A stand-in Supabase client: signed in, and its `ai` function answers with one goal. */
function fakeClient() {
  const invoke = jest.fn(async () => ({ data: { goals: [{ kind: 'taxonomy', goalId: 'dance-tango', confidence: 0.9, reason: 'It says tango.' }] }, error: null }));
  const client = { auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }), signInAnonymously: jest.fn() }, functions: { invoke } };
  return { client: client as unknown as SupabaseClient, invoke };
}

function env(values: Partial<Record<(typeof ENV)[number], string>>) {
  for (const key of ENV) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
}

let fetchSpy: jest.SpyInstance;

beforeEach(() => {
  for (const key of ENV) saved[key] = process.env[key];
  env({});
  created.mockReset();
  setSupabaseForTests(undefined);
  resetServices();
  fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new Error('no network in tests');
  });
});

afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  setSupabaseForTests(undefined);
  resetServices();
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

describe('getSupabase', () => {
  it('is null, and builds nothing, without both public env vars', () => {
    expect(getSupabase()).toBeNull();
    env({ EXPO_PUBLIC_SUPABASE_URL: 'https://example-ref.supabase.co' });
    expect(getSupabase()).toBeNull();
    env({ EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-placeholder' });
    expect(getSupabase()).toBeNull();
    env({ EXPO_PUBLIC_SUPABASE_URL: '  ', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-placeholder' });
    expect(getSupabase()).toBeNull();
    expect(created).not.toHaveBeenCalled();
  });

  it('builds one client, lazily, that keeps its session in AsyncStorage', () => {
    const { client } = fakeClient();
    created.mockReturnValue(client);
    env({ EXPO_PUBLIC_SUPABASE_URL: 'https://example-ref.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-placeholder' });
    expect(created).not.toHaveBeenCalled();
    expect(getSupabase()).toBe(client);
    expect(getSupabase()).toBe(client);
    expect(created).toHaveBeenCalledTimes(1);
    expect(created).toHaveBeenCalledWith('https://example-ref.supabase.co', 'anon-key-placeholder', {
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  });

  it('is null if the client cannot be built', () => {
    created.mockImplementation(() => {
      throw new Error('Invalid supabaseUrl');
    });
    env({ EXPO_PUBLIC_SUPABASE_URL: 'not a url', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-placeholder' });
    expect(getSupabase()).toBeNull();
  });

  it('can be replaced in tests, and put back', () => {
    const { client } = fakeClient();
    setSupabaseForTests(client);
    expect(getSupabase()).toBe(client);
    setSupabaseForTests(null);
    expect(getSupabase()).toBeNull();
    setSupabaseForTests(undefined);
    expect(getSupabase()).toBeNull();
    expect(created).not.toHaveBeenCalled();
  });
});

describe('the registry\'s ai service', () => {
  const isLocal = (ai: AiGoalService) => ai.peek === undefined;

  it('is the local one by default: no flag, no client, no network', async () => {
    const { client, invoke } = fakeClient();
    setSupabaseForTests(client);
    const { ai } = getServices();
    expect(isLocal(ai)).toBe(true);
    expect(await ai.guessGoals(TEXT)).toEqual(localGuess(TEXT));
    expect((await ai.generateTips({ name: 'Dance tango' }, 3)).source).toBe('mock');
    expect(invoke).not.toHaveBeenCalled();
    expect(created).not.toHaveBeenCalled();
  });

  it('stays local when the flag is off, even with Supabase configured', () => {
    env({ EXPO_PUBLIC_AI_ENABLED: '0', EXPO_PUBLIC_SUPABASE_URL: 'https://example-ref.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-placeholder' });
    expect(isLocal(getServices().ai)).toBe(true);
    // Off means off: the client is not even built.
    expect(created).not.toHaveBeenCalled();
  });

  it('stays local when the flag is on but the Supabase env is missing', async () => {
    env({ EXPO_PUBLIC_AI_ENABLED: '1' });
    const { ai } = getServices();
    expect(isLocal(ai)).toBe(true);
    expect((await ai.guessGoals(TEXT)).source).toBe('local');
    expect(created).not.toHaveBeenCalled();
  });

  it('is the Gemini adapter when the flag is on and there is a client', async () => {
    const { client, invoke } = fakeClient();
    created.mockReturnValue(client);
    env({ EXPO_PUBLIC_AI_ENABLED: 'true', EXPO_PUBLIC_SUPABASE_URL: 'https://example-ref.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-placeholder' });
    const { ai } = getServices();
    expect(isLocal(ai)).toBe(false);
    expect(created).toHaveBeenCalledTimes(1);
    const result = await ai.guessGoals(TEXT);
    expect(result.source).toBe('ai');
    expect(invoke).toHaveBeenCalledWith('ai', expect.objectContaining({ body: { op: 'guessGoals', locale: 'en', input: TEXT } }));
  });

  it('feeds the intent service, whichever it is', async () => {
    const drop = { kind: 'text', text: TEXT.text } as const;
    // Local: the scorer's chips, band and note, as before there was an AI layer.
    const local = await getServices().intent.chipsForDrop(drop);
    const scorer = localGuess(TEXT);
    expect(local).toMatchObject({ band: scorer.band, note: scorer.note, source: 'local' });
    expect(local.chips).toEqual(scorer.local?.goals.map((g) => ({ goalId: g.goalId, confidence: g.confidence })));
    expect(local.custom).toBeUndefined();

    // Swapped in the registry: the intent service follows, and custom goals ride along.
    const guessGoals = jest.fn(async () => ({
      goals: [
        { kind: 'custom' as const, label: 'Learn the ukulele', confidence: 0.8, reason: 'It says ukulele.' },
        { kind: 'taxonomy' as const, goalId: 'learn-guitar', confidence: 0.4, reason: '' },
      ],
      source: 'ai' as const,
      band: 'high' as const,
      note: 'It says ukulele.',
    }));
    setServices({ ai: { ...getServices().ai, guessGoals } });
    expect(await getServices().intent.chipsForDrop(drop, { locale: 'es' })).toEqual({
      chips: [{ goalId: 'learn-guitar', confidence: 0.4 }],
      custom: [{ label: 'Learn the ukulele', confidence: 0.8 }],
      band: 'high',
      note: 'It says ukulele.',
      question: undefined,
      source: 'ai',
    });
    expect(guessGoals).toHaveBeenCalledWith({ kind: 'text', text: TEXT.text, locale: 'es' });
  });
});
