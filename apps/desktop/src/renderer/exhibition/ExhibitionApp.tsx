import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { Dispatch } from 'react';

import { CommandPalette } from './components/CommandPalette';
import { Icon } from './components/icons';
import { InboxPopover } from './components/InboxPopover';
import { PosterWallHome } from './components/PosterWallHome';
import { SettingsModal } from './components/SettingsModal';
import { ThreadWorkspace } from './components/ThreadWorkspace';
import {
  WorkflowSidebar,
  type NewWindowTarget,
} from './components/WorkflowSidebar';
import {
  canGoBack,
  canGoForward,
  createInitialExhibitionState,
  exhibitionDemoReducer,
  getActiveSession,
  type DemoAction,
} from './engine/reducer';
import type { DemoSpeed, DemoState, DemoToast } from './engine/types';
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
const SESSION_HASH_PATTERN = /^#session=([^&]+)/;

interface ActiveOverlayState {
  state: DemoState;
  paletteOpen: boolean;
  inboxOpen: boolean;
  settingsOpen: boolean;
}

function resolveInitialStateFromHash(): DemoState {
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  const match = SESSION_HASH_PATTERN.exec(hash);
  const rawSessionId = match?.[1];
  if (rawSessionId !== undefined) {
    try {
      const sessionId = decodeURIComponent(rawSessionId);
      if (sessionId.length > 0) {
        return createInitialExhibitionState({
          initialView: 'thread',
          initialSessionId: sessionId,
        });
      }
    } catch {
      return createInitialExhibitionState({ initialView: 'home' });
    }
  }
  return createInitialExhibitionState({ initialView: 'home' });
}

function ToastStack({
  state,
  localToasts,
  dispatch,
  onDismissLocalToast,
}: {
  state: DemoState;
  localToasts: readonly DemoToast[];
  dispatch: Dispatch<DemoAction>;
  onDismissLocalToast: (toastId: string) => void;
}): React.JSX.Element | null {
  const toasts = [...state.toasts, ...localToasts];
  if (toasts.length === 0) return null;

  const localIds = new Set(localToasts.map((toast) => toast.id));

  return (
    <div aria-label="通知" className="pi-toasts" role="region">
      {toasts.map((toast) => {
        const actionSessionId = toast.actionSessionId;
        const isLocal = localIds.has(toast.id);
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
                    type: 'OPEN_THREAD',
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
              className="pi-toast__close"
              onClick={() => {
                if (isLocal) {
                  onDismissLocalToast(toast.id);
                } else {
                  dispatch({ type: 'DISMISS_TOAST', toastId: toast.id });
                }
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
    resolveInitialStateFromHash,
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [localToasts, setLocalToasts] = useState<DemoToast[]>([]);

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
  const localToastTimers = useRef(new Map<string, number>());
  const localToastSeqRef = useRef(0);

  const dismissLocalToast = useCallback((toastId: string): void => {
    const timer = localToastTimers.current.get(toastId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      localToastTimers.current.delete(toastId);
    }
    setLocalToasts((prev) => prev.filter((item) => item.id !== toastId));
  }, []);

  const pushLocalToast = useCallback(
    (text: string, tone: DemoToast['tone'] = 'warn'): void => {
      localToastSeqRef.current += 1;
      const id = `local-toast-${String(localToastSeqRef.current)}`;
      setLocalToasts((prev) => [...prev, { id, text, tone }]);
      const timer = window.setTimeout(() => {
        localToastTimers.current.delete(id);
        setLocalToasts((prev) => prev.filter((item) => item.id !== id));
      }, TOAST_LIFETIME_MS);
      localToastTimers.current.set(id, timer);
    },
    [],
  );

  const handleOpenInNewWindow = useCallback(
    (target?: NewWindowTarget): void => {
      const bridge = window.pioneerExhibition;
      if (bridge === undefined) {
        pushLocalToast('当前未连接独立窗口桥接，无法新建独立窗口', 'warn');
        return;
      }
      void bridge
        .openWindow(target)
        .then((result) => {
          if (!result.ok) {
            pushLocalToast(
              `最多同时打开 ${String(result.windowCount)} 个独立演示窗口，请先关闭其他窗口`,
              'warn',
            );
          }
        })
        .catch(() => {
          pushLocalToast('打开独立窗口失败，请稍后重试', 'warn');
        });
    },
    [pushLocalToast],
  );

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
    const localTimers = localToastTimers.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
      for (const timer of localTimers.values()) window.clearTimeout(timer);
      localTimers.clear();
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

      if (mod && !event.altKey && !event.shiftKey && lowerKey === 'i') {
        const activeSession = getActiveSession(current.state);
        if (activeSession !== undefined) {
          event.preventDefault();
          dispatch({
            type: 'TOGGLE_RIGHT_PANEL',
            sessionId: activeSession.id,
          });
        }
        return;
      }

      if (mod && !event.altKey && !event.shiftKey && lowerKey === 'j') {
        const activeSession = getActiveSession(current.state);
        if (activeSession !== undefined) {
          event.preventDefault();
          dispatch({
            type: 'TOGGLE_TERMINAL',
            sessionId: activeSession.id,
          });
        }
        return;
      }

      if (mod && !event.altKey && event.shiftKey && lowerKey === 'n') {
        event.preventDefault();
        setPaletteOpen(false);
        setInboxOpen(false);
        setSettingsOpen(false);
        const activeSession = getActiveSession(current.state);
        handleOpenInNewWindow(
          activeSession !== undefined
            ? { view: 'thread', sessionId: activeSession.id }
            : { view: 'home' },
        );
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
        dispatch({ type: 'GO_HOME' });
        return;
      }

      if (
        event.altKey &&
        !mod &&
        !event.shiftKey &&
        event.key === 'ArrowLeft'
      ) {
        if (canGoBack(current.state)) {
          event.preventDefault();
          dispatch({ type: 'NAV_BACK' });
        }
        return;
      }

      if (
        event.altKey &&
        !mod &&
        !event.shiftKey &&
        event.key === 'ArrowRight'
      ) {
        if (canGoForward(current.state)) {
          event.preventDefault();
          dispatch({ type: 'NAV_FORWARD' });
        }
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
  }, [handleOpenInNewWindow]);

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
  }, []);

  const activeSession = getActiveSession(state);
  const activeWorkspace =
    activeSession !== undefined
      ? state.workspaces.find(
          (candidate) => candidate.id === activeSession.workspaceId,
        )
      : undefined;

  const isThreadView =
    state.activeView === 'thread' &&
    activeSession !== undefined &&
    activeWorkspace !== undefined;
  const showFloatingSidebarExpand = state.sidebarCollapsed && isThreadView;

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
        onOpenInNewWindow={handleOpenInNewWindow}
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

        {isThreadView ? (
          <ThreadWorkspace
            dispatch={dispatch}
            onOpenInNewWindow={handleOpenInNewWindow}
            session={activeSession}
            state={state}
            workspace={activeWorkspace}
          />
        ) : (
          <PosterWallHome
            dispatch={dispatch}
            onOpenInNewWindow={handleOpenInNewWindow}
            state={state}
          />
        )}
      </main>

      <CommandPalette
        dispatch={dispatch}
        onClose={closeCommandPalette}
        onOpenInNewWindow={handleOpenInNewWindow}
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
        open={settingsOpen}
        state={state}
      />
      <ToastStack
        dispatch={dispatch}
        localToasts={localToasts}
        onDismissLocalToast={dismissLocalToast}
        state={state}
      />
    </div>
  );
}
