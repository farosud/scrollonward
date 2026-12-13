import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { act } from 'react';
import { Text } from 'react-native';
import { createRoot, type Root } from 'test-renderer';

import { AppProvider, HydrationGate, useApp } from '../AppContext';
import { defaults } from '../schema';
import { saveState } from '../storage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Stands in for a screen: records every state it was ever rendered with. */
const seen: string[] = [];
function Screen() {
  const app = useApp();
  seen.push(`${app.phase}/${app.onboardingStep}`);
  return <Text>{`screen:${app.phase}/${app.onboardingStep}`}</Text>;
}

const tree = (
  <AppProvider>
    <HydrationGate fallback={<Text>splash</Text>}>
      <Screen />
    </HydrationGate>
  </AppProvider>
);

const text = (root: Root) => JSON.stringify(root.container.toJSON());

let root: Root;

beforeEach(async () => {
  seen.length = 0;
  await AsyncStorage.clear();
  root = createRoot();
});

afterEach(async () => {
  await act(async () => root.unmount());
});

describe('HydrationGate', () => {
  it('renders only the fallback before the stored state has loaded', async () => {
    await saveState({ ...defaults, phase: 'app' });
    // A sync act commits the first render and runs effects, but the storage read is still pending.
    act(() => root.render(tree));
    expect(text(root)).toContain('splash');
    expect(text(root)).not.toContain('screen:');
    expect(seen).toEqual([]);
    await act(async () => undefined);
  });

  it('lands a user who finished onboarding on their saved phase, never on the defaults', async () => {
    await saveState({ ...defaults, phase: 'app', onboardingStep: 'trial' });
    await act(async () => root.render(tree));
    expect(text(root)).toContain('screen:app/trial');
    expect(text(root)).not.toContain('splash');
    expect(seen.every((s) => s === 'app/trial')).toBe(true);
  });

  it('resumes onboarding at the saved step', async () => {
    await saveState({ ...defaults, phase: 'onboarding', onboardingStep: 'dropzone' });
    await act(async () => root.render(tree));
    expect(text(root)).toContain('screen:onboarding/dropzone');
    expect(seen).not.toContain('splash/welcome');
  });

  it('shows the screens with defaults when nothing is stored', async () => {
    await act(async () => root.render(tree));
    expect(text(root)).toContain('screen:splash/welcome');
  });
});
