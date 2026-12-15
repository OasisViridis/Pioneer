import type {
  PanelId,
  SessionId,
} from '../../shared/contracts/session-workspace';
import {
  createInspectorState,
  inspectorReducer,
  type InspectorAction,
  type InspectorDiffMode,
  type InspectorState,
  type InspectorSurface,
} from './inspector-state';

export function panelToSurface(panel: PanelId): InspectorSurface {
  switch (panel) {
    case 'diff':
      return 'diff';
    case 'outputs':
      return 'preview';
    case 'context':
      return 'context';
    case 'runlog':
      return 'logs';
    case 'capabilities':
      return 'capabilities';
  }
}

export function surfaceToPanel(surface: InspectorSurface): PanelId {
  switch (surface) {
    case 'diff':
      return 'diff';
    case 'preview':
      return 'outputs';
    case 'context':
      return 'context';
    case 'logs':
      return 'runlog';
    case 'capabilities':
      return 'capabilities';
  }
}

export interface SessionInspectorUiState {
  readonly collapsed: boolean;
  readonly inspector: InspectorState;
  readonly lastPanel: PanelId;
}

const DEFAULT_ENTRY: SessionInspectorUiState = {
  collapsed: false,
  inspector: createInspectorState(),
  lastPanel: 'diff',
};

const entries = new Map<SessionId, SessionInspectorUiState>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function getOrDefault(sessionId: SessionId): SessionInspectorUiState {
  return entries.get(sessionId) ?? DEFAULT_ENTRY;
}

function updateEntry(
  sessionId: SessionId,
  updater: (current: SessionInspectorUiState) => SessionInspectorUiState,
): void {
  const current = getOrDefault(sessionId);
  const next = updater(current);
  if (next === current) return;
  entries.set(sessionId, next);
  emit();
}

export const inspectorUiStore = {
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  get(sessionId: SessionId): SessionInspectorUiState {
    return getOrDefault(sessionId);
  },

  dispatchInspector(sessionId: SessionId, action: InspectorAction): void {
    updateEntry(sessionId, (current) => {
      const nextInspector = inspectorReducer(current.inspector, action);
      if (nextInspector === current.inspector) return current;
      const nextLastPanel =
        nextInspector.activeSurface !== null
          ? surfaceToPanel(nextInspector.activeSurface)
          : current.lastPanel;
      return {
        ...current,
        inspector: nextInspector,
        lastPanel: nextLastPanel,
      };
    });
  },

  setCollapsed(sessionId: SessionId, collapsed: boolean): void {
    updateEntry(sessionId, (current) => {
      if (current.collapsed === collapsed && !collapsed) return current;
      const nextInspector =
        collapsed && current.inspector.maximized
          ? inspectorReducer(current.inspector, { type: 'TOGGLE_MAXIMIZED' })
          : current.inspector;
      if (
        current.collapsed === collapsed &&
        nextInspector === current.inspector
      )
        return current;
      return {
        ...current,
        collapsed,
        inspector: nextInspector,
      };
    });
  },

  focusPanel(sessionId: SessionId, panel: PanelId): void {
    const surface = panelToSurface(panel);
    updateEntry(sessionId, (current) => {
      const nextInspector = inspectorReducer(current.inspector, {
        type: 'OPEN_SURFACE',
        surface,
      });
      if (
        !current.collapsed &&
        current.lastPanel === panel &&
        nextInspector === current.inspector
      ) {
        return current;
      }
      return {
        collapsed: false,
        inspector: nextInspector,
        lastPanel: panel,
      };
    });
  },

  toggleMaximize(sessionId: SessionId): void {
    updateEntry(sessionId, (current) => ({
      ...current,
      collapsed: false,
      inspector: inspectorReducer(current.inspector, {
        type: 'TOGGLE_MAXIMIZED',
      }),
    }));
  },

  setMaximized(sessionId: SessionId, maximized: boolean): void {
    updateEntry(sessionId, (current) => {
      if (current.inspector.maximized === maximized) return current;
      return {
        ...current,
        inspector: inspectorReducer(current.inspector, {
          type: 'TOGGLE_MAXIMIZED',
        }),
      };
    });
  },

  setDiffMode(sessionId: SessionId, mode: InspectorDiffMode): void {
    updateEntry(sessionId, (current) => {
      if (current.inspector.diffMode === mode) return current;
      return {
        ...current,
        inspector: inspectorReducer(current.inspector, {
          type: 'SET_DIFF_MODE',
          mode,
        }),
      };
    });
  },

  setHideTests(sessionId: SessionId, hide: boolean): void {
    updateEntry(sessionId, (current) => {
      if (current.inspector.hideTests === hide) return current;
      return {
        ...current,
        inspector: inspectorReducer(current.inspector, {
          type: 'SET_HIDE_TESTS',
          hide,
        }),
      };
    });
  },
};
