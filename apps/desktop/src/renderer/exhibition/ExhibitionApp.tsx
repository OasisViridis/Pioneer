import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  canGoBack,
  canGoForward,
  createInitialExhibitionState,
  exhibitionDemoReducer,
  getActiveSession,
} from './engine/reducer';
import type { DemoSpeed, DemoState, DemoToast } from './engine/types';
import { EXHIBITION_RENDERER_MARKER } from './markers';
import { hashFor, type ExhibitionWindowTarget } from './window-protocol';
import Sidebar from './Sidebar';
import Home from './Home';
import Thread from './Thread';
import {
  CommandPalette,
  InboxPopover,
  SettingsModal,
  Toasts,
} from './Overlays';
import { IconBtn } from './ui';

const STREAM_MS: Record<DemoSpeed, number> = {
  slow: 420,
  normal: 210,
  fast: 85,
};
const VERIFY_MS: Record<DemoSpeed, number> = {
  slow: 520,
  normal: 280,
  fast: 130,
};
const TOAST_MS = 4500;
const SESSION_HASH = /^#session=([^&]+)/;

/** #session=<id> opens a thread, anything else lands on 主页 — same contract as the Electron window protocol */
function fromHash(): DemoState {
  const m = SESSION_HASH.exec(
    typeof window !== 'undefined' ? window.location.hash : '',
  );
  if (m?.[1]) {
    try {
      const id = decodeURIComponent(m[1]);
      if (id)
        return createInitialExhibitionState({
          initialView: 'thread',
          initialSessionId: id,
        });
    } catch {
      /* fall through */
    }
  }
  return createInitialExhibitionState({ initialView: 'home' });
}

export function ExhibitionApp() {
  const [state, dispatch] = useReducer(
    exhibitionDemoReducer,
    undefined,
    fromHash,
  );
  const [palette, setPalette] = useState(false);
  const [inbox, setInbox] = useState(false);
  const [settings, setSettings] = useState(false);
  const [local, setLocal] = useState<DemoToast[]>([]);
  const latest = useRef({ state, palette });
  useEffect(() => {
    latest.current = { state, palette };
  }, [state, palette]);
  const timers = useRef(new Map<string, number>());
  const seq = useRef(0);

  const pushLocal = useCallback(
    (text: string, tone: DemoToast['tone'] = 'warn') => {
      const id = `local-${String(++seq.current)}`;
      setLocal((t) => [...t, { id, text, tone }]);
      window.setTimeout(() => {
        setLocal((t) => t.filter((x) => x.id !== id));
      }, TOAST_MS);
    },
    [],
  );

  /* independent OS windows: the Electron bridge when present, a hash URL in a plain browser */
  const openWindow = useCallback(
    (target?: ExhibitionWindowTarget) => {
      const bridge = window.pioneerExhibition;
      if (bridge) {
        void bridge
          .openWindow(target)
          .then((r) => {
            if (!r.ok)
              pushLocal(
                `最多同时打开 ${String(r.windowCount)} 个独立演示窗口，请先关闭其他窗口`,
              );
          })
          .catch(() => {
            pushLocal('打开独立窗口失败，请稍后重试');
          });
        return;
      }
      const url = `${window.location.origin}${window.location.pathname}${window.location.search}${hashFor(target)}`;
      let w: Window | null = null;
      try {
        w = window.open(url, '_blank', 'noopener=no,width=1440,height=900');
      } catch {
        w = null;
      }
      if (!w)
        pushLocal(
          `浏览器预览未连接独立窗口桥接，已生成地址 ${hashFor(target)}；在桌面应用中会打开独立窗口`,
          'neutral',
        );
    },
    [pushLocal],
  );

  useEffect(() => {
    document.documentElement.dataset.motion = state.motion;
  }, [state.motion]);
  useEffect(() => {
    document.documentElement.dataset.exhibitionBuild =
      EXHIBITION_RENDERER_MARKER;
  }, []);
  // a hash typed into this window navigates without a reload
  useEffect(() => {
    const h = () => {
      const m = SESSION_HASH.exec(window.location.hash);
      if (m?.[1])
        dispatch({ type: 'OPEN_THREAD', sessionId: decodeURIComponent(m[1]) });
      else if (window.location.hash === '#home') dispatch({ type: 'GO_HOME' });
    };
    window.addEventListener('hashchange', h);
    return () => {
      window.removeEventListener('hashchange', h);
    };
  }, []);

  const anyRunning = state.sessions.some((s) => s.phase === 'running');
  const anyVerifying = state.sessions.some((s) => s.phase === 'verifying');
  useEffect(() => {
    if (!anyRunning) return;
    const t = window.setInterval(() => {
      dispatch({ type: 'TICK_STREAM' });
    }, STREAM_MS[state.demoSpeed]);
    return () => {
      window.clearInterval(t);
    };
  }, [anyRunning, state.demoSpeed]);
  useEffect(() => {
    if (!anyVerifying) return;
    const t = window.setInterval(() => {
      dispatch({ type: 'TICK_VERIFY' });
    }, VERIFY_MS[state.demoSpeed]);
    return () => {
      window.clearInterval(t);
    };
  }, [anyVerifying, state.demoSpeed]);
  useEffect(() => {
    const ids = new Set(state.toasts.map((t) => t.id));
    for (const t of state.toasts)
      if (!timers.current.has(t.id))
        timers.current.set(
          t.id,
          window.setTimeout(() => {
            timers.current.delete(t.id);
            dispatch({ type: 'DISMISS_TOAST', toastId: t.id });
          }, TOAST_MS),
        );
    for (const [id, tm] of timers.current)
      if (!ids.has(id)) {
        window.clearTimeout(tm);
        timers.current.delete(id);
      }
  }, [state.toasts]);

  const closeAll = () => {
    setPalette(false);
    setInbox(false);
    setSettings(false);
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const { state: st, palette: pal } = latest.current;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const cur = getActiveSession(st);
      if (mod && !e.altKey && !e.shiftKey && k === 'k') {
        e.preventDefault();
        if (pal) setPalette(false);
        else {
          closeAll();
          setPalette(true);
        }
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && k === 'b') {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_SIDEBAR' });
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && k === 'i' && cur) {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_RIGHT_PANEL', sessionId: cur.id });
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && k === 'j' && cur) {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_TERMINAL', sessionId: cur.id });
        return;
      }
      if (mod && !e.altKey && e.shiftKey && k === 'n') {
        e.preventDefault();
        closeAll();
        openWindow(
          cur ? { view: 'thread', sessionId: cur.id } : { view: 'home' },
        );
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && k === 'n') {
        e.preventDefault();
        closeAll();
        dispatch({
          type: 'CREATE_SESSION',
          workspaceId: st.selectedWorkspaceId,
        });
        return;
      }
      if (e.altKey && !mod && !e.shiftKey && k === '0') {
        e.preventDefault();
        closeAll();
        dispatch({ type: 'GO_HOME' });
        return;
      }
      if (e.altKey && !mod && !e.shiftKey && e.key === 'ArrowLeft') {
        if (canGoBack(st)) {
          e.preventDefault();
          dispatch({ type: 'NAV_BACK' });
        }
        return;
      }
      if (e.altKey && !mod && !e.shiftKey && e.key === 'ArrowRight') {
        if (canGoForward(st)) {
          e.preventDefault();
          dispatch({ type: 'NAV_FORWARD' });
        }
        return;
      }
      if (e.altKey && !mod && !e.shiftKey && e.key === ',') {
        e.preventDefault();
        setPalette(false);
        setInbox(false);
        setSettings((o) => !o);
      }
    };
    window.addEventListener('keydown', h);
    return () => {
      window.removeEventListener('keydown', h);
    };
  }, [openWindow]);

  const cur = getActiveSession(state);
  const ws = cur && state.workspaces.find((w) => w.id === cur.workspaceId);
  const isThread = state.activeView === 'thread' && !!cur && !!ws;

  return (
    <div
      className="h-full flex bg-canvas text-ink overflow-hidden"
      data-exhibition-build={EXHIBITION_RENDERER_MARKER}
      data-motion={state.motion}
      data-sidebar-collapsed={state.sidebarCollapsed}
    >
      <Sidebar
        state={state}
        dispatch={dispatch}
        inboxOpen={inbox}
        onToggleInbox={() => {
          setInbox((o) => !o);
          setPalette(false);
          setSettings(false);
        }}
        onOpenPalette={() => {
          closeAll();
          setPalette(true);
        }}
        onOpenSettings={() => {
          closeAll();
          setSettings(true);
        }}
        onOpenWindow={openWindow}
      />
      <main className="relative flex-1 min-w-0 h-full flex">
        {state.sidebarCollapsed && (
          <div className="absolute left-2 top-2 z-30">
            <IconBtn
              icon="sidebar"
              label="展开侧栏"
              title="展开侧栏 (Ctrl+B)"
              onClick={() => {
                dispatch({ type: 'TOGGLE_SIDEBAR' });
              }}
              className="bg-paper/80 backdrop-blur shadow-[0_0_0_1px_var(--color-silver)]"
            />
          </div>
        )}
        {isThread ? (
          <Thread
            state={state}
            session={cur}
            workspace={ws}
            dispatch={dispatch}
            onOpenWindow={openWindow}
            overlayOpen={palette || settings || inbox}
          />
        ) : (
          <Home state={state} dispatch={dispatch} onOpenWindow={openWindow} />
        )}
      </main>
      <CommandPalette
        open={palette}
        state={state}
        dispatch={dispatch}
        onClose={() => {
          setPalette(false);
        }}
        onOpenWindow={openWindow}
        onOpenSettings={() => {
          closeAll();
          setSettings(true);
        }}
      />
      <InboxPopover
        open={inbox}
        state={state}
        dispatch={dispatch}
        onClose={() => {
          setInbox(false);
        }}
      />
      <SettingsModal
        open={settings}
        state={state}
        dispatch={dispatch}
        onClose={() => {
          setSettings(false);
        }}
      />
      <Toasts
        toasts={state.toasts}
        local={local}
        dispatch={dispatch}
        dismissLocal={(id) => {
          setLocal((t) => t.filter((x) => x.id !== id));
        }}
      />
    </div>
  );
}

export default ExhibitionApp;
