import AsyncStorage from '@react-native-async-storage/async-storage';

import { defaults, migrate } from '../schema';
import { LEGACY_KEY, SCHEMA_VERSION, STORAGE_KEY, clearState, createWriter, loadState, saveState } from '../storage';

beforeEach(() => AsyncStorage.clear());

describe('storage', () => {
  it('returns defaults when nothing is stored', async () => {
    expect(await loadState(migrate)).toEqual(defaults);
  });

  it('round trips state under the versioned key', async () => {
    const state = { ...defaults, phase: 'app' as const, city: 'Mendoza', goalIds: ['tango' as const], languages: ['English', 'Spanish'] };
    await saveState(state);
    expect(JSON.parse((await AsyncStorage.getItem(STORAGE_KEY))!).version).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(2);
    expect(await loadState(migrate)).toEqual(state);
  });

  it('falls back to defaults on corrupt JSON or a newer schema', async () => {
    await AsyncStorage.setItem(STORAGE_KEY, '{not json');
    expect(await loadState(migrate)).toEqual(defaults);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 99, state: { phase: 'app' } }));
    expect(await loadState(migrate)).toEqual(defaults);
  });

  it('repairs fields of the wrong type', () => {
    const s = migrate({ phase: 'nowhere', onboardingStep: 'selfie', goalIds: 'tango', city: 7, remDays: 3 }, 1);
    expect(s.phase).toBe('splash');
    expect(s.onboardingStep).toBe('selfie');
    expect(s.goalIds).toEqual([]);
    expect(s.city).toBe('');
    expect(s.remDays).toBe(3);
  });

  it('keeps only goals the board can show, so stale ids never reach the feed or Explore', () => {
    const board = (goalId: unknown) => ({ id: `b-${String(goalId)}`, goalId, kind: 'text', label: String(goalId), image: 0, createdAt: 1 });
    const s = migrate(
      {
        // A taxonomy id from another build, a retired id, a prototype key, junk and a repeat.
        goalIds: ['calm', 'dance-tango', 'retired-goal', 'constructor', 42, null, 'calm', 'run-5k'],
        board: [board('calm'), board('retired-goal'), null, board('run')],
      },
      1,
    );
    expect(s.goalIds).toEqual(['calm', 'tango', 'run']);
    expect(s.board.map((b) => b.goalId)).toEqual(['calm', 'run']);
    // A healthy board comes back as it was.
    const healthy = { ...defaults, goalIds: ['paris' as const, 'bando' as const], board: [board('paris'), board('bando')] };
    expect(migrate(healthy, 1)).toEqual(healthy);
  });

  it('migrates the first demo format', async () => {
    await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify({ phase: 'onboarding', onboardingStep: 'dropzone', language: 'Spanish', city: 'Other' }));
    const s = await loadState(migrate);
    expect(s.languages).toEqual(['Spanish']);
    expect(s.city).toBe('');
    expect(s.onboardingStep).toBe('dropzone');
  });

  it('debounces writes and clears', async () => {
    jest.useFakeTimers();
    (AsyncStorage.setItem as jest.Mock).mockClear();
    const w = createWriter(100);
    w.schedule({ ...defaults, city: 'A' });
    w.schedule({ ...defaults, city: 'B' });
    expect(await AsyncStorage.getItem(STORAGE_KEY)).toBeNull();
    jest.advanceTimersByTime(100);
    jest.useRealTimers();
    await w.flush();
    await new Promise((r) => setTimeout(r, 0));
    expect((await loadState(migrate)).city).toBe('B');
    expect((AsyncStorage.setItem as jest.Mock).mock.calls.length).toBe(1);
    await clearState();
    expect(await loadState(migrate)).toEqual(defaults);
  });
});
