import { describe, expect, it } from 'vitest';
import {
  initialSessionWorkspaceState,
  sessionWorkspaceReducer,
} from '../../apps/desktop/src/renderer/state/session-workspace-reducer';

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

function withMessages() {
  let state = sessionWorkspaceReducer(initialSessionWorkspaceState, {
    type: 'CREATE_SESSION',
    id: 'session:source',
    project,
  });
  for (const value of ['first message', 'second message']) {
    state = sessionWorkspaceReducer(state, {
      type: 'UPDATE_DRAFT',
      id: 'session:source',
      value,
    });
    state = sessionWorkspaceReducer(state, {
      type: 'SAVE_MESSAGE',
      id: 'session:source',
    });
  }
  return sessionWorkspaceReducer(state, {
    type: 'UPDATE_DRAFT',
    id: 'session:source',
    value: 'private draft',
  });
}

describe('branching a saved conversation', () => {
  it('copies only the history through the selected point into an independent session', () => {
    const sourceState = withMessages();
    const source = sourceState.sessions[0];
    const result = sessionWorkspaceReducer(sourceState, {
      type: 'BRANCH_FROM_MESSAGE',
      sourceId: 'session:source',
      messageIndex: 0,
      id: 'session:branch',
      occurredAt: 123,
    });
    const child = result.sessions.find(
      (session) => session.id === 'session:branch',
    );
    expect(result.activeTabId).toBe('session:branch');
    expect(result.sessions[0]).toBe(source);
    expect(child?.messages).toEqual(['first message']);
    expect(child?.messages).not.toBe(source?.messages);
    expect(child?.lastActivityAt).toBe(123);
    expect(child?.draft).toBe('');
    expect(child?.runtimeMode).toBe(source?.runtimeMode);
    expect(child?.providerInstanceId).toBe(source?.providerInstanceId);
    expect(child?.branchOrigin).toEqual({
      sessionId: 'session:source',
      messageIndex: 0,
      messageText: 'first message',
    });
    expect(source?.draft).toBe('private draft');
    expect(source?.messages).toEqual(['first message', 'second message']);
  });

  it('rejects missing source, out-of-range point, and duplicate identifiers', () => {
    const state = withMessages();
    for (const action of [
      {
        type: 'BRANCH_FROM_MESSAGE',
        sourceId: 'session:missing',
        messageIndex: 0,
        id: 'session:new',
      },
      {
        type: 'BRANCH_FROM_MESSAGE',
        sourceId: 'session:source',
        messageIndex: 2,
        id: 'session:new',
      },
      {
        type: 'BRANCH_FROM_MESSAGE',
        sourceId: 'session:source',
        messageIndex: -1,
        id: 'session:new',
      },
      {
        type: 'BRANCH_FROM_MESSAGE',
        sourceId: 'session:source',
        messageIndex: 0,
        id: 'session:source',
      },
    ] as const) {
      expect(sessionWorkspaceReducer(state, action)).toBe(state);
    }
  });
});
