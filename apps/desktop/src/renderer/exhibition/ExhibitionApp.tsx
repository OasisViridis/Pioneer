import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { Dispatch } from 'react';

import { ExhibitionCommandPalette } from './components/ExhibitionCommandPalette';
import { ExhibitionInbox } from './components/ExhibitionInbox';
import { ExhibitionLibrary } from './components/ExhibitionLibrary';
import { ExhibitionPet } from './components/ExhibitionPet';
import { ExhibitionSettings } from './components/ExhibitionSettings';
import { ExhibitionStatusBar } from './components/ExhibitionStatusBar';
import { ExhibitionTitleBar } from './components/ExhibitionTitleBar';
import { ExhibitionWorkbench } from './components/ExhibitionWorkbench';
import {
  createInitialDemoState,
  exhibitionDemoReducer,
  type DemoAction,
} from './engine/reducer';
import type { DemoSpeed, DemoState } from './engine/types';
import { EXHIBITION_RENDERER_MARKER } from './markers';

const STREAM_INTERVAL_MS: Record<DemoSpeed, number> = {
  slow: 420,
  normal: 210,
  fast: 85,
};

const VERIFY_INTERVAL_MS: Record<DemoSpeed, number> = {
  slow: 520,
  normal: 280,
  fast: 130,
};

const TOAST_LIFETIME_MS = 4500;

const PRESET_KEYS: readonly {
  key: string;
  preset: 'focus' | 'review' | 'deliver' | 'console';
}[] = [
  { key: '1', preset: 'focus' },
  { key: '2', preset: 'review' },
  { key: '3', preset: 'deliver' },
  { key: '4', preset: 'console' },
];

interface ActiveState {
  state: DemoState;
  paletteOpen: boolean;
  inboxOpen: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function ToastStack({
  state,
  dispatch,
}: {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
}): React.JSX.Element | null {
  if (state.toasts.length === 0) return null;
  return (
    <div className="exhibition-toasts" aria-label="通知" role="region">
      {state.toasts.map((toast) => {
        const actionSessionId = toast.actionSessionId;
        return (
          <div
            className={`exhibition-toast exhibition-toast--${toast.tone}`}
            key={toast.id}
            role="status"
          >
            <p className="exhibition-toast__text">{toast.text}</p>
            <div className="exhibition-toast__actions">
              {toast.actionLabel !== undefined &&
              actionSessionId !== undefined ? (
                <button
                  className="exhibition-toast__action"
                  onClick={() => {
                    dispatch({
                      type: 'OPEN_SESSION',
                      sessionId: actionSessionId,
                    });
                  }}
                  type="button"
                >
                  {toast.actionLabel}
                </button>
              ) : null}
              <button
                aria-label="关闭通知"
                className="exhibition-toast__close"
                onClick={() => {
                  dispatch({ type: 'DISMISS_TOAST', toastId: toast.id });
                }}
                type="button"
              >
                ×
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ExhibitionApp(): React.JSX.Element {
  const [state, dispatch] = useReducer(
    exhibitionDemoReducer,
    undefined,
    createInitialDemoState,
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);

  const latest = useRef<ActiveState>({ state, paletteOpen, inboxOpen });

  useEffect(() => {
    latest.current = { state, paletteOpen, inboxOpen };
  }, [state, paletteOpen, inboxOpen]);

  const toastTimers = useRef(new Map<string, number>());

  useEffect(() => {
    document.documentElement.dataset.motion = state.motion;
  }, [state.motion]);

  useEffect(() => {
    document.documentElement.dataset.exhibitionBuild =
      EXHIBITION_RENDERER_MARKER;
  }, []);

  const anyRunning = state.sessions.some(
    (session) => session.phase === 'running',
  );
  const anyVerifying = state.sessions.some(
    (session) => session.phase === 'verifying',
  );

  useEffect(() => {
    if (!anyRunning) return undefined;
    const timer = window.setInterval(() => {
      dispatch({ type: 'TICK_STREAM' });
    }, STREAM_INTERVAL_MS[state.demoSpeed]);
    return () => {
      window.clearInterval(timer);
    };
  }, [anyRunning, state.demoSpeed]);

  useEffect(() => {
    if (!anyVerifying) return undefined;
    const timer = window.setInterval(() => {
      dispatch({ type: 'TICK_VERIFY' });
    }, VERIFY_INTERVAL_MS[state.demoSpeed]);
    return () => {
      window.clearInterval(timer);
    };
  }, [anyVerifying, state.demoSpeed]);

  useEffect(() => {
    const activeIds = new Set(state.toasts.map((toast) => toast.id));
    for (const toast of state.toasts) {
      if (toastTimers.current.has(toast.id)) continue;
      const timer = window.setTimeout(() => {
        toastTimers.current.delete(toast.id);
        dispatch({ type: 'DISMISS_TOAST', toastId: toast.id });
      }, TOAST_LIFETIME_MS);
      toastTimers.current.set(toast.id, timer);
    }
    for (const [id, timer] of toastTimers.current) {
      if (!activeIds.has(id)) {
        window.clearTimeout(timer);
        toastTimers.current.delete(id);
      }
    }
  }, [state.toasts]);

  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing) return;
      const current = latest.current;
      const editable = isEditableTarget(event.target);

      const commandToggle =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        (event.key === 'k' || event.key === 'K');
      if (commandToggle) {
        event.preventDefault();
        if (current.paletteOpen) {
          setPaletteOpen(false);
        } else {
          setPaletteOpen(true);
          setInboxOpen(false);
        }
        return;
      }

      if (event.key === 'Escape') {
        if (current.paletteOpen) {
          event.preventDefault();
          setPaletteOpen(false);
          return;
        }
        if (current.inboxOpen) {
          event.preventDefault();
          setInboxOpen(false);
        }
        return;
      }

      if (editable) return;
      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      const key = event.key.toLowerCase();
      const isSessionView = current.state.sessions.some(
        (session) => session.id === current.state.activeView,
      );

      if (key === '0') {
        event.preventDefault();
        dispatch({ type: 'SET_ACTIVE_VIEW', view: 'library' });
        return;
      }
      if (key === ',') {
        event.preventDefault();
        dispatch({ type: 'SET_ACTIVE_VIEW', view: 'settings' });
        return;
      }

      const preset = PRESET_KEYS.find((entry) => entry.key === key);
      if (preset !== undefined) {
        if (!isSessionView) return;
        event.preventDefault();
        dispatch({ type: 'APPLY_LAYOUT_PRESET', preset: preset.preset });
        return;
      }

      if (key === 'n' && !event.shiftKey) {
        event.preventDefault();
        dispatch({
          type: 'CREATE_SESSION',
          workspaceId: current.state.selectedWorkspaceId,
        });
        return;
      }
      if (key === 'w' && !event.shiftKey) {
        if (current.state.openSessionIds.includes(current.state.activeView)) {
          event.preventDefault();
          dispatch({
            type: 'CLOSE_SESSION_TAB',
            sessionId: current.state.activeView,
          });
        }
        return;
      }
      if (key === 't' && event.shiftKey) {
        event.preventDefault();
        dispatch({ type: 'REOPEN_LAST_CLOSED' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const openCommandPalette = useCallback(() => {
    setPaletteOpen(true);
    setInboxOpen(false);
  }, []);
  const closeCommandPalette = useCallback(() => {
    setPaletteOpen(false);
  }, []);
  const toggleInbox = useCallback(() => {
    setInboxOpen((open) => !open);
  }, []);
  const closeInbox = useCallback(() => {
    setInboxOpen(false);
  }, []);

  const activeSession = state.sessions.find(
    (session) => session.id === state.activeView,
  );
  const activeWorkspace = activeSession
    ? state.workspaces.find(
        (workspace) => workspace.id === activeSession.workspaceId,
      )
    : undefined;

  const renderMain = (): React.JSX.Element => {
    if (state.activeView === 'library') {
      return <ExhibitionLibrary state={state} dispatch={dispatch} />;
    }
    if (state.activeView === 'settings') {
      return <ExhibitionSettings state={state} dispatch={dispatch} />;
    }
    if (activeSession !== undefined && activeWorkspace !== undefined) {
      return (
        <ExhibitionWorkbench
          state={state}
          session={activeSession}
          workspace={activeWorkspace}
          dispatch={dispatch}
          onOpenCommandPalette={openCommandPalette}
          onComposerFocusChange={setComposerFocused}
        />
      );
    }
    return <ExhibitionLibrary state={state} dispatch={dispatch} />;
  };

  return (
    <div
      className="exhibition-app"
      data-exhibition-build={EXHIBITION_RENDERER_MARKER}
      data-motion={state.motion}
    >
      <ExhibitionTitleBar
        state={state}
        dispatch={dispatch}
        inboxOpen={inboxOpen}
        onToggleInbox={toggleInbox}
        onOpenCommandPalette={openCommandPalette}
      />
      <main className="exhibition-app__main">{renderMain()}</main>
      <ExhibitionStatusBar
        state={state}
        dispatch={dispatch}
        onMenuOpenChange={setStatusMenuOpen}
      />
      <ExhibitionCommandPalette
        open={paletteOpen}
        state={state}
        dispatch={dispatch}
        onClose={closeCommandPalette}
      />
      <ExhibitionInbox
        open={inboxOpen}
        state={state}
        dispatch={dispatch}
        onClose={closeInbox}
      />
      <ExhibitionPet
        pet={state.pet}
        dimmed={composerFocused || paletteOpen || inboxOpen || statusMenuOpen}
        dispatch={dispatch}
      />
      <ToastStack state={state} dispatch={dispatch} />
    </div>
  );
}
