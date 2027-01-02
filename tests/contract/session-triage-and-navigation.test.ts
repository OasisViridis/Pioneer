import { describe, expect, it } from 'vitest';
import type {
  SessionTabId,
  SessionTriageStatus,
  SessionWorkspaceState,
} from '../../apps/desktop/src/shared/contracts/workspace';
import {
  initialSessionWorkspaceState,
  sessionWorkspaceReducer,
} from '../../apps/desktop/src/renderer/state/session-workspace-reducer';
import {
  applyTriageStatus,
  captureTriageUndo,
  createTriageUndoSnapshot,
  filterSessionsByTriage,
  groupSessionsByTriage,
  transitionSessionTriage,
  triageStatusOf,
  triageUpdatedAtOf,
  undoLastTriage,
} from '../../apps/desktop/src/renderer/state/triage';
import {
  canNavigateBack,
  canNavigateForward,
  createNavigationHistory,
  currentNavigationTarget,
  MAX_NAVIGATION_HISTORY,
  navigateBack,
  navigateForward,
  navigateHome,
  pruneNavigationHistory,
  pushNavigation,
  type NavigationTarget,
} from '../../apps/desktop/src/renderer/state/navigation-history';

const project = {
  id: 'alpha',
  name: 'Alpha',
  absolutePath: 'C:/Projects/alpha',
  description: null,
  technologies: [],
  hasGitRepository: false,
  lastModifiedAt: '2026-10-03T00:00:00.000Z',
  coverSeed: 'alpha',
};

function sessionWithMessages(): SessionWorkspaceState {
  let state = sessionWorkspaceReducer(initialSessionWorkspaceState, {
    type: 'CREATE_SESSION',
    id: 'session:source',
    project,
  });
  state = sessionWorkspaceReducer(state, {
    type: 'UPDATE_DRAFT',
    id: 'session:source',
    value: 'kept message',
  });
  state = sessionWorkspaceReducer(state, {
    type: 'SAVE_MESSAGE',
    id: 'session:source',
  });
  return state;
}

describe('triage transitions and one-step undo', () => {
  it('updates status and timestamp without dropping messages', () => {
    let state = sessionWithMessages();
    const before = state.sessions[0];
    if (!before) throw new Error('Expected created session');
    expect(triageStatusOf(before)).toBe('active');
    expect(triageUpdatedAtOf(before)).toBeNull();
    const snapshot = captureTriageUndo(before);
    const transition = transitionSessionTriage(
      state,
      'session:source',
      'snoozed',
      4_000,
    );
    if (!transition) throw new Error('Expected triage transition');
    expect(transition.snapshot).toEqual(snapshot);
    state = transition.state;
    const snoozed = state.sessions[0];
    if (!snoozed) throw new Error('Expected snoozed session');
    expect(snoozed.triage).toBe('snoozed');
    expect(snoozed.triageUpdatedAt).toBe(4_000);
    expect(snoozed.messages).toEqual(['kept message']);
    expect(state.sessions).toHaveLength(1);

    const nextSnapshot = createTriageUndoSnapshot(snoozed);
    const settled = transitionSessionTriage(
      state,
      'session:source',
      'settled',
      5_000,
    );
    if (!settled) throw new Error('Expected second triage transition');
    state = settled.state;
    expect(state.sessions[0]?.triage).toBe('settled');

    const undone = undoLastTriage(state, nextSnapshot);
    const restored = undone.sessions[0];
    expect(restored?.triage).toBe('snoozed');
    expect(restored?.triageUpdatedAt).toBe(4_000);
    expect(restored?.messages).toEqual(['kept message']);

    const original = undoLastTriage(undone, snapshot);
    expect(original.sessions[0]?.triage).toBe('active');
    expect(original.sessions[0]?.triageUpdatedAt).toBeNull();
    expect(original.sessions[0]?.messages).toEqual(['kept message']);
  });

  it('wires triage actions through the workspace reducer and fails closed on invalid input', () => {
    let state = sessionWithMessages();
    state = sessionWorkspaceReducer(state, {
      type: 'SET_SESSION_TRIAGE',
      id: 'session:source',
      status: 'settled',
      occurredAt: 9_000,
    });
    const session = state.sessions[0];
    if (!session) throw new Error('Expected triaged session');
    expect(session.triage).toBe('settled');
    expect(session.triageUpdatedAt).toBe(9_000);
    expect(session.messages).toEqual(['kept message']);

    const snapshot = createTriageUndoSnapshot({
      ...session,
      triage: 'active',
      triageUpdatedAt: 100,
    });
    const undone = sessionWorkspaceReducer(state, {
      type: 'UNDO_TRIAGE',
      snapshot,
    });
    expect(undone.sessions[0]?.triage).toBe('active');
    expect(undone.sessions[0]?.triageUpdatedAt).toBe(100);

    const before = state;
    expect(
      sessionWorkspaceReducer(state, {
        type: 'SET_SESSION_TRIAGE',
        id: 'session:source',
        status: 'snoozed',
        occurredAt: Number.NaN,
      }),
    ).toBe(before);
    expect(
      sessionWorkspaceReducer(state, {
        type: 'SET_SESSION_TRIAGE',
        id: 'session:missing',
        status: 'snoozed',
        occurredAt: 10_000,
      }),
    ).toBe(before);
    expect(
      sessionWorkspaceReducer(state, {
        type: 'SET_SESSION_TRIAGE',
        id: 'session:source',
        status: 'archived' as SessionTriageStatus,
        occurredAt: 11_000,
      }),
    ).toBe(before);
    expect(applyTriageStatus(session, 'snoozed', Number.NaN)).toBe(session);
  });

  it('groups and filters sessions by triage without deleting or mutating them', () => {
    let state = initialSessionWorkspaceState;
    for (const id of ['session:a', 'session:b', 'session:c'] as const) {
      state = sessionWorkspaceReducer(state, {
        type: 'CREATE_SESSION',
        id,
        project,
      });
    }
    state = sessionWorkspaceReducer(state, {
      type: 'SET_SESSION_TRIAGE',
      id: 'session:b',
      status: 'snoozed',
      occurredAt: 100,
    });
    state = sessionWorkspaceReducer(state, {
      type: 'SET_SESSION_TRIAGE',
      id: 'session:c',
      status: 'settled',
      occurredAt: 200,
    });
    const before = [...state.sessions];
    const buckets = groupSessionsByTriage(state.sessions);
    expect(buckets.active.map((session) => session.id)).toEqual(['session:a']);
    expect(buckets.snoozed.map((session) => session.id)).toEqual(['session:b']);
    expect(buckets.settled.map((session) => session.id)).toEqual(['session:c']);
    expect(buckets.active[0]).toBe(before[0]);
    expect(buckets.settled[0]).toBe(before[2]);
    expect(
      filterSessionsByTriage(state.sessions, 'snoozed').map(
        (session) => session.id,
      ),
    ).toEqual(['session:b']);
    expect(state.sessions).toEqual(before);
    expect(state.sessions).toHaveLength(3);
  });
});

describe('single-window navigation history', () => {
  it('pushes targets, suppresses consecutive duplicates, and supports back and forward', () => {
    let history = createNavigationHistory('library');
    expect(currentNavigationTarget(history)).toBe('library');
    expect(canNavigateBack(history)).toBe(false);
    expect(canNavigateForward(history)).toBe(false);

    history = pushNavigation(history, 'session:a');
    expect(history.entries).toEqual(['library', 'session:a']);
    expect(history.index).toBe(1);
    expect(canNavigateBack(history)).toBe(true);
    expect(canNavigateForward(history)).toBe(false);
    expect(pushNavigation(history, 'session:a')).toBe(history);

    history = pushNavigation(history, 'session:b');
    expect(history.entries).toEqual(['library', 'session:a', 'session:b']);
    history = navigateBack(history);
    expect(currentNavigationTarget(history)).toBe('session:a');
    expect(history.index).toBe(1);
    expect(canNavigateForward(history)).toBe(true);
    history = navigateForward(history);
    expect(currentNavigationTarget(history)).toBe('session:b');
    expect(history.index).toBe(2);
    expect(navigateForward(history)).toBe(history);
  });

  it('truncates the forward stack when pushing after going back', () => {
    let history = createNavigationHistory('library');
    history = pushNavigation(history, 'session:a');
    history = pushNavigation(history, 'session:b');
    history = navigateBack(navigateBack(history));
    expect(currentNavigationTarget(history)).toBe('library');
    expect(canNavigateForward(history)).toBe(true);

    history = pushNavigation(history, 'settings');
    expect(history.entries).toEqual(['library', 'settings']);
    expect(history.index).toBe(1);
    expect(canNavigateForward(history)).toBe(false);
    expect(currentNavigationTarget(history)).toBe('settings');
  });

  it('caps history length at the maximum and keeps the newest cursor', () => {
    let history = createNavigationHistory('library');
    for (let index = 0; index < MAX_NAVIGATION_HISTORY + 10; index += 1) {
      const target: NavigationTarget = `session:${String(index)}`;
      history = pushNavigation(history, target);
    }
    expect(history.entries).toHaveLength(MAX_NAVIGATION_HISTORY);
    expect(history.index).toBe(MAX_NAVIGATION_HISTORY - 1);
    expect(history.entries[0]).toBe('session:10');
    expect(history.entries.at(-1)).toBe(
      `session:${String(MAX_NAVIGATION_HISTORY + 9)}`,
    );
    expect(currentNavigationTarget(history)).toBe(
      `session:${String(MAX_NAVIGATION_HISTORY + 9)}`,
    );
    expect(canNavigateForward(history)).toBe(false);
  });

  it('navigates home by pushing the library target', () => {
    let history = createNavigationHistory('library');
    history = pushNavigation(history, 'session:a');
    history = pushNavigation(history, 'session:b');
    history = navigateBack(history);
    const home = navigateHome(history);
    expect(home.entries).toEqual(['library', 'session:a', 'library']);
    expect(home.index).toBe(2);
    expect(currentNavigationTarget(home)).toBe('library');
    expect(canNavigateBack(home)).toBe(true);
    expect(canNavigateForward(home)).toBe(false);
    expect(navigateHome(home)).toBe(home);
  });

  it('prunes deleted sessions safely and keeps a valid cursor', () => {
    let history = createNavigationHistory('library');
    history = pushNavigation(history, 'session:a');
    history = pushNavigation(history, 'session:b');
    history = pushNavigation(history, 'session:c');
    history = navigateBack(history);
    expect(currentNavigationTarget(history)).toBe('session:b');

    const valid = new Set<SessionTabId>(['library', 'session:a', 'session:c']);
    const pruned = pruneNavigationHistory(history, valid);
    expect(pruned.entries).toEqual(['library', 'session:a', 'session:c']);
    expect(pruned.index).toBe(1);
    expect(currentNavigationTarget(pruned)).toBe('session:a');
    expect(history.entries).toEqual([
      'library',
      'session:a',
      'session:b',
      'session:c',
    ]);

    const forwardPruned = pruneNavigationHistory(
      {
        entries: ['session:a', 'session:b'],
        index: 0,
      },
      ['library', 'session:b'],
    );
    expect(forwardPruned.entries).toEqual(['session:b']);
    expect(forwardPruned.index).toBe(0);
    expect(currentNavigationTarget(forwardPruned)).toBe('session:b');

    const fallback = pruneNavigationHistory(
      { entries: ['session:a', 'session:b'], index: 1 },
      ['library'],
    );
    expect(fallback.entries).toEqual(['library']);
    expect(fallback.index).toBe(0);
    expect(currentNavigationTarget(fallback)).toBe('library');

    const empty = pruneNavigationHistory({ entries: [], index: 9 }, [
      'library',
    ]);
    expect(empty.entries).toEqual(['library']);
    expect(empty.index).toBe(0);
  });
});
