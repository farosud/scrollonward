import AsyncStorage from '@react-native-async-storage/async-storage';

import { defaults, migrate } from '../schema';
import { LEGACY_KEY, STORAGE_KEY, clearState, createWriter, loadState, saveState } from '../storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(() => AsyncStorage.clear());

describe('storage', () => {
  it('returns defaults when nothing is stored', async () => {
    expect(await loadState(migrate)).toEqual(defaults);
  });

  it('round trips state under the versioned key', async () => {
    const state = { ...defaults, phase: 'app' as const, city: 'Mendoza', goalIds: ['tango' as const], languages: ['English', 'Spanish'] };
    await saveState(state);
    expect(JSON.parse((await AsyncStorage.getItem(STORAGE_KEY))!).version).toBe(1);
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
