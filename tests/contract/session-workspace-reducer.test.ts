import { describe, expect, it } from 'vitest';
import {
  initialSessionWorkspaceState,
  sessionWorkspaceReducer,
} from '../../apps/desktop/src/renderer/state/session-workspace-reducer';
import { DEFAULT_RUNTIME_MODE } from '../../apps/desktop/src/shared/contracts/workspace';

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

describe('session workspace reducer', () => {
  it('closes and reopens sessions without losing drafts and defaults runtimeMode to full-access', () => {
    let state = sessionWorkspaceReducer(initialSessionWorkspaceState, {
      type: 'CREATE_SESSION',
      id: 'session:a',
      project,
    });
    expect(state.sessions[0]?.runtimeMode).toBe(DEFAULT_RUNTIME_MODE);
    expect(DEFAULT_RUNTIME_MODE).toBe('full-access');
    state = sessionWorkspaceReducer(state, {
      type: 'UPDATE_DRAFT',
      id: 'session:a',
      value: 'retain me',
    });
    state = sessionWorkspaceReducer(state, {
      type: 'CLOSE_TAB',
      tabId: 'session:a',
    });
    expect(state.activeTabId).toBe('library');
    expect(state.sessions[0]?.draft).toBe('retain me');
    state = sessionWorkspaceReducer(state, {
      type: 'OPEN_SESSION',
      id: 'session:a',
    });
    expect(state.openSessionIds).toEqual(['session:a']);
    expect(state.sessions[0]?.draft).toBe('retain me');
  });

  it('rejects invalid identifiers, blank titles, invalid dock ratios, and closing pinned tabs', () => {
    expect(
      sessionWorkspaceReducer(initialSessionWorkspaceState, {
        type: 'CREATE_SESSION',
        id: 'session: ',
        project,
      }),
    ).toBe(initialSessionWorkspaceState);
    const state = sessionWorkspaceReducer(initialSessionWorkspaceState, {
      type: 'CREATE_SESSION',
      id: 'session:a',
      project,
    });
    expect(
      sessionWorkspaceReducer(state, {
        type: 'RENAME_SESSION',
        id: 'session:a',
        title: ' ',
      }),
    ).toBe(state);
    expect(
      sessionWorkspaceReducer(state, {
        type: 'SET_DOCK_RATIO',
        id: 'session:a',
        ratio: Number.NaN,
      }),
    ).toBe(state);
    expect(
      sessionWorkspaceReducer(state, { type: 'CLOSE_TAB', tabId: 'library' }),
    ).toBe(state);
    expect(
      sessionWorkspaceReducer(state, { type: 'CLOSE_TAB', tabId: 'settings' }),
    ).toBe(state);
  });

  it('shows the RunLog panel without hiding an already visible panel', () => {
    let state = sessionWorkspaceReducer(initialSessionWorkspaceState, {
      type: 'CREATE_SESSION',
      id: 'session:a',
      project,
    });
    expect(state.sessions[0]?.dock.hidden).toContain('runlog');
    state = sessionWorkspaceReducer(state, {
      type: 'SHOW_PANEL',
      id: 'session:a',
      panel: 'runlog',
    });
    expect(state.sessions[0]?.dock.hidden).not.toContain('runlog');
    const shown = state;
    state = sessionWorkspaceReducer(state, {
      type: 'SHOW_PANEL',
      id: 'session:a',
      panel: 'runlog',
    });
    expect(state).toBe(shown);
    expect(state.sessions[0]?.dock.columns.flat()).toContain('runlog');
  });
});

describe('workspace home preferences', () => {
  it('persists pinned and read-only project ids without touching sessions', () => {
    let state = sessionWorkspaceReducer(initialSessionWorkspaceState, {
      type: 'CREATE_SESSION',
      id: 'session:a',
      project,
    });
    state = sessionWorkspaceReducer(state, {
      type: 'SET_PROJECT_PINNED',
      projectId: 'alpha',
      pinned: true,
    });
    state = sessionWorkspaceReducer(state, {
      type: 'SET_PROJECT_READ_ONLY',
      projectId: 'alpha',
      readOnly: true,
    });
    expect(state.pinnedProjectIds).toEqual(['alpha']);
    expect(state.readOnlyProjectIds).toEqual(['alpha']);
    const unchanged = state;
    expect(
      sessionWorkspaceReducer(state, {
        type: 'SET_PROJECT_PINNED',
        projectId: 'alpha',
        pinned: true,
      }),
    ).toBe(unchanged);
    state = sessionWorkspaceReducer(state, {
      type: 'SET_PROJECT_PINNED',
      projectId: 'alpha',
      pinned: false,
    });
    state = sessionWorkspaceReducer(state, {
      type: 'SET_PROJECT_READ_ONLY',
      projectId: 'alpha',
      readOnly: false,
    });
    expect(state.pinnedProjectIds).toEqual([]);
    expect(state.readOnlyProjectIds).toEqual([]);
    expect(state.sessions[0]?.draft).toBe('');
  });

  it('records recently closed tabs (newest first, max 5) and forgets them on reopen', () => {
    let state = initialSessionWorkspaceState;
    for (let index = 0; index < 7; index += 1) {
      state = sessionWorkspaceReducer(state, {
        type: 'CREATE_SESSION',
        id: `session:${String(index)}`,
        project,
      });
      state = sessionWorkspaceReducer(state, {
        type: 'CLOSE_TAB',
        tabId: `session:${String(index)}`,
      });
    }
    expect(state.closedSessionIds).toEqual([
      'session:6',
      'session:5',
      'session:4',
      'session:3',
      'session:2',
    ]);
    state = sessionWorkspaceReducer(state, {
      type: 'OPEN_SESSION',
      id: 'session:4',
    });
    expect(state.closedSessionIds).toEqual([
      'session:6',
      'session:5',
      'session:3',
      'session:2',
    ]);
    expect(state.activeTabId).toBe('session:4');
  });
});
