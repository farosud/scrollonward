import {
  addGoalToBoard,
  addPlanItem,
  advance,
  boardGoalIds,
  createDrop,
  defaultProfile,
  dropSignal,
  emptyBoard,
  initialProgress,
  isEntitled,
  planProgress,
  removeGoalFromBoard,
  resolveSubscription,
  retreat,
  startTrial,
  toggleArea,
  toggleLanguage,
  togglePlanItem,
} from '..';

describe('domain helpers', () => {
  it('keeps one tile per goal on the board', () => {
    let b = addGoalToBoard(emptyBoard(), 'dance-tango', { id: 'a', now: 1 }, { kind: 'link' });
    b = addGoalToBoard(b, 'dance-tango', { id: 'b', now: 2 });
    b = addGoalToBoard(b, 'visit-paris', { id: 'c', now: 3 });
    expect(boardGoalIds(b)).toEqual(['dance-tango', 'visit-paris']);
    expect(boardGoalIds(removeGoalFromBoard(b, 'dance-tango'))).toEqual(['visit-paris']);
  });

  it('builds drops and reads their signal', () => {
    const d = createDrop({ kind: 'text', text: 'run 10k' }, { id: 'd1', now: 5 }, ['run-10k', 'run-10k']);
    expect(d).toMatchObject({ id: 'd1', createdAt: 5, goalIds: ['run-10k'] });
    expect(dropSignal({ kind: 'link', url: 'https://x.test', provider: 'article', title: 'Tango' })).toBe('Tango · https://x.test');
  });

  it('tracks the plan', () => {
    let p = addPlanItem([], { id: '1', title: 'Class', goal: 'dance-tango', done: false });
    p = addPlanItem(p, { id: '1', title: 'Again', goal: 'dance-tango', done: false });
    expect(planProgress(togglePlanItem(p, '1'))).toEqual({ done: 1, total: 1, pct: 100 });
  });

  it('toggles languages and caps life areas at six', () => {
    let u = toggleLanguage(defaultProfile(), 'Spanish');
    expect(u.languages).toEqual(['English', 'Spanish']);
    for (const a of ['Mind', 'Career', 'Money', 'Home'] as const) u = toggleArea(u, a);
    expect(u.areas).toHaveLength(6);
  });

  it('walks onboarding forward and back', () => {
    expect(advance(initialProgress()).step).toBe('swap');
    expect(advance({ phase: 'onboarding', step: 'trial' }).phase).toBe('paywall');
    expect(retreat({ phase: 'onboarding', step: 'welcome' }).phase).toBe('splash');
  });

  it('starts a trial and rolls it into an active plan', () => {
    const t = startTrial('annual', 7, 0);
    expect(isEntitled(t)).toBe(true);
    expect(resolveSubscription(t, 86_400_000).status).toBe('trial');
    expect(resolveSubscription(t, 8 * 86_400_000).status).toBe('active');
  });
});
