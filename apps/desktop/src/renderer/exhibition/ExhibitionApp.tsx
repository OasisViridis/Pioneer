import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type {
  CSSProperties,
  Dispatch,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';

import { CommandPalette } from './components/CommandPalette';
import { Icon } from './components/icons';
import { InboxPopover } from './components/InboxPopover';
import { PosterWallHome } from './components/PosterWallHome';
import { SettingsModal } from './components/SettingsModal';
import { ThreadWorkspace } from './components/ThreadWorkspace';
import { WorkflowSidebar } from './components/WorkflowSidebar';
import {
  createInitialDemoState,
  exhibitionDemoReducer,
  getActivePane,
  getPaneSession,
  type DemoAction,
} from './engine/reducer';
import type { DemoPane, DemoSpeed, DemoState } from './engine/types';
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

interface ActiveOverlayState {
  state: DemoState;
  paletteOpen: boolean;
  inboxOpen: boolean;
  settingsOpen: boolean;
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
    <div aria-label="通知" className="pi-toasts" role="region">
      {state.toasts.map((toast) => {
        const actionSessionId = toast.actionSessionId;
        return (
          <div
            className="pi-toast"
            data-tone={toast.tone}
            key={toast.id}
            role="status"
          >
            <p className="pi-toast__text">{toast.text}</p>
            {toast.actionLabel !== undefined &&
            actionSessionId !== undefined ? (
              <button
                className="pi-toast__action"
                onClick={() => {
                  dispatch({
                    type: 'OPEN_VIEW',
                    view: actionSessionId,
                  });
                }}
                type="button"
              >
                {toast.actionLabel}
              </button>
            ) : null}
            <button
              aria-label="关闭通知"
              className="pi-toast__close"
              onClick={() => {
                dispatch({ type: 'DISMISS_TOAST', toastId: toast.id });
              }}
              type="button"
            >
              <Icon name="close" size={12} />
            </button>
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
  const [settingsOpen, setSettingsOpen] = useState(false);

  const panesHostRef = useRef<HTMLDivElement>(null);
  const splitDragRef = useRef<number | null>(null);

  const latest = useRef<ActiveOverlayState>({
    state,
    paletteOpen,
    inboxOpen,
    settingsOpen,
  });

  useEffect(() => {
    latest.current = { state, paletteOpen, inboxOpen, settingsOpen };
  }, [state, paletteOpen, inboxOpen, settingsOpen]);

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
      const mod = event.ctrlKey || event.metaKey;
      const lowerKey = event.key.toLowerCase();

      if (mod && !event.altKey && !event.shiftKey && lowerKey === 'k') {
        event.preventDefault();
        if (current.paletteOpen) {
          setPaletteOpen(false);
        } else {
          setPaletteOpen(true);
          setInboxOpen(false);
          setSettingsOpen(false);
        }
        return;
      }

      if (mod && !event.altKey && !event.shiftKey && lowerKey === 'b') {
        event.preventDefault();
        dispatch({ type: 'TOGGLE_SIDEBAR' });
        return;
      }

      if (mod && !event.altKey && !event.shiftKey && lowerKey === 'j') {
        const activePane = getActivePane(current.state);
        const visibleSession =
          (activePane
            ? getPaneSession(current.state, activePane)
            : undefined) ??
          current.state.panes
            .map((pane) => getPaneSession(current.state, pane))
            .find((session) => session !== undefined);
        if (visibleSession !== undefined) {
          event.preventDefault();
          dispatch({ type: 'TOGGLE_TERMINAL', sessionId: visibleSession.id });
        }
        return;
      }

      if (mod && !event.altKey && !event.shiftKey && lowerKey === 'n') {
        event.preventDefault();
        setPaletteOpen(false);
        setInboxOpen(false);
        setSettingsOpen(false);
        dispatch({
          type: 'CREATE_SESSION',
          workspaceId: current.state.selectedWorkspaceId,
        });
        return;
      }

      if (event.altKey && !mod && !event.shiftKey && lowerKey === '0') {
        event.preventDefault();
        setPaletteOpen(false);
        setInboxOpen(false);
        setSettingsOpen(false);
        dispatch({ type: 'OPEN_VIEW', view: 'library' });
        return;
      }

      if (event.altKey && !mod && !event.shiftKey && event.key === ',') {
        event.preventDefault();
        setPaletteOpen(false);
        setInboxOpen(false);
        setSettingsOpen((open) => !open);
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
    setSettingsOpen(false);
  }, []);

  const closeCommandPalette = useCallback(() => {
    setPaletteOpen(false);
  }, []);

  const toggleInbox = useCallback(() => {
    setInboxOpen((open) => !open);
    setPaletteOpen(false);
    setSettingsOpen(false);
  }, []);

  const closeInbox = useCallback(() => {
    setInboxOpen(false);
  }, []);

  const openSettings = useCallback(() => {
    setSettingsOpen(true);
    setPaletteOpen(false);
    setInboxOpen(false);
  }, []);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    for (const pane of latest.current.state.panes) {
      if (pane.view === 'settings') {
        dispatch({ type: 'OPEN_VIEW', view: 'library', paneId: pane.id });
      }
    }
  }, []);

  const applySplitFromPointer = (clientX: number): void => {
    const host = panesHostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = ((clientX - rect.left) / rect.width) * 100;
    dispatch({ type: 'SET_PANE_SPLIT_RATIO', ratio });
  };

  const handleSplitterPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    splitDragRef.current = event.pointerId;
  };

  const handleSplitterPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ): void => {
    if (splitDragRef.current === null) return;
    applySplitFromPointer(event.clientX);
  };

  const stopSplitterDrag = (): void => {
    splitDragRef.current = null;
  };

  const handleSplitterKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>,
  ): void => {
    const step = event.shiftKey ? 8 : 3;
    let next: number | null = null;
    if (event.key === 'ArrowLeft') next = state.paneSplitRatio - step;
    else if (event.key === 'ArrowRight') next = state.paneSplitRatio + step;
    else if (event.key === 'Home') next = 28;
    else if (event.key === 'End') next = 72;
    else if (event.key === 'Enter') next = 50;
    if (next === null) return;
    event.preventDefault();
    dispatch({ type: 'SET_PANE_SPLIT_RATIO', ratio: next });
  };

  const renderPaneContent = (
    pane: DemoPane,
    isActivePane: boolean,
  ): React.JSX.Element => {
    if (pane.view === 'library' || pane.view === 'settings') {
      return (
        <PosterWallHome dispatch={dispatch} paneId={pane.id} state={state} />
      );
    }
    const session = getPaneSession(state, pane);
    const workspace = session
      ? state.workspaces.find(
          (candidate) => candidate.id === session.workspaceId,
        )
      : undefined;
    if (session !== undefined && workspace !== undefined) {
      return (
        <ThreadWorkspace
          dispatch={dispatch}
          isActivePane={isActivePane}
          paneCount={state.panes.length}
          paneId={pane.id}
          session={session}
          state={state}
          workspace={workspace}
        />
      );
    }
    return (
      <PosterWallHome dispatch={dispatch} paneId={pane.id} state={state} />
    );
  };

  const isSplit = state.panes.length === 2;
  const firstPane = state.panes[0];
  const secondPane = state.panes[1];
  const showFloatingSidebarExpand =
    state.sidebarCollapsed &&
    firstPane !== undefined &&
    firstPane.view !== 'library' &&
    firstPane.view !== 'settings';
  const effectiveSettingsOpen =
    settingsOpen || state.panes.some((pane) => pane.view === 'settings');

  const paneStyleFor = (index: number): CSSProperties | undefined => {
    if (!isSplit) return undefined;
    const pct = index === 0 ? state.paneSplitRatio : 100 - state.paneSplitRatio;
    return { flex: `${String(pct)} 1 0%` };
  };

  const renderPane = (pane: DemoPane, index: number): React.JSX.Element => {
    const isActivePane = pane.id === state.activePaneId;
    return (
      <div
        className="pi-pane"
        data-active={isActivePane}
        data-pane-id={pane.id}
        data-split={isSplit}
        key={pane.id}
        onFocusCapture={() => {
          if (isSplit && state.activePaneId !== pane.id) {
            dispatch({ type: 'FOCUS_PANE', paneId: pane.id });
          }
        }}
        onMouseDownCapture={() => {
          if (isSplit && state.activePaneId !== pane.id) {
            dispatch({ type: 'FOCUS_PANE', paneId: pane.id });
          }
        }}
        style={paneStyleFor(index)}
      >
        {renderPaneContent(pane, isActivePane)}
      </div>
    );
  };

  return (
    <div
      className="pi-app"
      data-exhibition-build={EXHIBITION_RENDERER_MARKER}
      data-motion={state.motion}
      data-sidebar-collapsed={state.sidebarCollapsed}
    >
      <WorkflowSidebar
        dispatch={dispatch}
        inboxOpen={inboxOpen}
        onOpenCommandPalette={openCommandPalette}
        onOpenSettings={openSettings}
        onToggleInbox={toggleInbox}
        state={state}
      />

      <main className="pi-app__main">
        {showFloatingSidebarExpand ? (
          <button
            aria-label="展开侧栏"
            className="pi-icon-btn pi-sidebar-expand"
            onClick={() => {
              dispatch({ type: 'TOGGLE_SIDEBAR' });
            }}
            title="展开侧栏 (Ctrl+B)"
            type="button"
          >
            <Icon name="sidebar" size={16} />
          </button>
        ) : null}

        <div className="pi-panes" ref={panesHostRef}>
          {firstPane !== undefined ? renderPane(firstPane, 0) : null}
          {isSplit && secondPane !== undefined ? (
            <>
              <div
                aria-label="调整左右分屏比例"
                aria-orientation="vertical"
                aria-valuemax={72}
                aria-valuemin={28}
                aria-valuenow={state.paneSplitRatio}
                aria-valuetext={`${String(state.paneSplitRatio)}% / ${String(100 - state.paneSplitRatio)}%`}
                className="pi-pane__splitter"
                onDoubleClick={() => {
                  dispatch({ type: 'SET_PANE_SPLIT_RATIO', ratio: 50 });
                }}
                onKeyDown={handleSplitterKeyDown}
                onLostPointerCapture={stopSplitterDrag}
                onPointerCancel={stopSplitterDrag}
                onPointerDown={handleSplitterPointerDown}
                onPointerMove={handleSplitterPointerMove}
                onPointerUp={stopSplitterDrag}
                role="separator"
                tabIndex={0}
              />
              {renderPane(secondPane, 1)}
            </>
          ) : null}
        </div>
      </main>

      <CommandPalette
        dispatch={dispatch}
        onClose={closeCommandPalette}
        onOpenSettings={openSettings}
        open={paletteOpen}
        state={state}
      />
      <InboxPopover
        dispatch={dispatch}
        onClose={closeInbox}
        open={inboxOpen}
        state={state}
      />
      <SettingsModal
        dispatch={dispatch}
        onClose={closeSettings}
        open={effectiveSettingsOpen}
        state={state}
      />
      <ToastStack dispatch={dispatch} state={state} />
    </div>
  );
}
