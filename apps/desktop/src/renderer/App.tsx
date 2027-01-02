import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ServerConnectionInfo } from '../shared/contracts/desktop-bridge';
import type {
  PanelId,
  ProjectSummary,
  SessionId,
} from '../shared/contracts/workspace';
import { ProjectLibrary } from './components/ProjectLibrary';
import { SessionTabStrip } from './components/SessionTabStrip';
import { SessionWorkbench } from './components/SessionWorkbench';
import { SettingsView } from './components/SettingsView';
import {
  buildPrioritizedInbox,
  CommandPalette,
  InboxPopover,
  Toasts,
  type V22Toast,
} from './components/V22Overlays';
import { V22Icon } from './components/V22Primitives';
import { useSettings } from './hooks/use-settings';
import { shouldIgnoreComposerShortcut } from './state/composer-commands';
import { inspectorUiStore } from './state/inspector-ui-store';
import {
  canNavigateBack,
  canNavigateForward,
  createNavigationHistory,
  currentNavigationTarget,
  navigateBack,
  navigateForward,
  pruneNavigationHistory,
  pushNavigation,
  type NavigationHistoryState,
  type NavigationTarget,
} from './state/navigation-history';
import { pioneerStore } from './state/pioneer-store';
import './styles/motion.css';

function isTextInputElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export const App = ({
  connection,
  onResetConnection,
}: {
  connection?: ServerConnectionInfo;
  onResetConnection?: (reason?: string) => void;
} = {}): React.JSX.Element => {
  const snapshot = useSyncExternalStore(
    pioneerStore.subscribe,
    pioneerStore.getSnapshot,
  );
  const settings = useSettings();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteSuppressRestore, setPaletteSuppressRestore] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [toasts, setToasts] = useState<V22Toast[]>([]);
  const [navHistory, setNavHistory] = useState<NavigationHistoryState>(() =>
    createNavigationHistory('library'),
  );
  const hydratedRef = useRef(false);
  const navStepRef = useRef(false);
  const toastTimersRef = useRef(new Map<string, number>());

  useEffect(() => {
    void pioneerStore.bootstrap(connection);
  }, [connection]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string): void => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback(
    (
      text: string,
      tone: V22Toast['tone'] = 'neutral',
      options?: Pick<V22Toast, 'actionLabel' | 'onAction'>,
    ): void => {
      const id = `toast:${crypto.randomUUID()}`;
      setToasts((current) => [
        ...current.slice(-3),
        { id, text, tone, ...options },
      ]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((current) => current.filter((toast) => toast.id !== id));
      }, 4500);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    return pioneerStore.onToast((toast) => {
      pushToast(toast.text, toast.tone);
    });
  }, [pushToast]);

  const state = snapshot.workspace;
  const dispatch = pioneerStore.dispatch;
  const inbox = buildPrioritizedInbox(state.sessions);

  const validNavTargets = useMemo(
    () =>
      new Set<NavigationTarget>([
        'library',
        'settings',
        ...state.sessions.map((session) => session.id),
      ]),
    [state.sessions],
  );

  useEffect(() => {
    if (snapshot.phase !== 'ready') {
      hydratedRef.current = false;
      return;
    }
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      setNavHistory(createNavigationHistory(state.activeTabId));
      return;
    }
    if (navStepRef.current) {
      navStepRef.current = false;
      setNavHistory((current) =>
        pruneNavigationHistory(current, validNavTargets),
      );
      return;
    }
    setNavHistory((current) =>
      pushNavigation(
        pruneNavigationHistory(current, validNavTargets),
        state.activeTabId,
      ),
    );
  }, [snapshot.phase, state.activeTabId, validNavTargets]);

  const navigateToTarget = useCallback(
    (target: NavigationTarget): void => {
      if (target === state.activeTabId) return;
      if (
        target === 'library' ||
        target === 'settings' ||
        state.openSessionIds.includes(target)
      ) {
        dispatch({ type: 'ACTIVATE_TAB', tabId: target });
      } else {
        dispatch({ type: 'OPEN_SESSION', id: target });
      }
      navStepRef.current = true;
    },
    [dispatch, state.activeTabId, state.openSessionIds],
  );

  const handleNavBack = useCallback((): void => {
    const next = navigateBack(navHistory);
    if (next === navHistory) return;
    setNavHistory(next);
    navigateToTarget(currentNavigationTarget(next));
  }, [navHistory, navigateToTarget]);

  const handleNavForward = useCallback((): void => {
    const next = navigateForward(navHistory);
    if (next === navHistory) return;
    setNavHistory(next);
    navigateToTarget(currentNavigationTarget(next));
  }, [navHistory, navigateToTarget]);

  useEffect(() => {
    const handleGlobalShortcut = (event: KeyboardEvent): void => {
      if (shouldIgnoreComposerShortcut(event)) return;
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === 'KeyK'
      ) {
        if (document.querySelector('dialog[open]')) return;
        event.preventDefault();
        setInboxOpen(false);
        setPaletteSuppressRestore(false);
        setPaletteOpen((open) => !open);
        return;
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === 'KeyB'
      ) {
        if (
          isTextInputElement(event.target) ||
          document.querySelector('[role="dialog"], dialog[open]')
        )
          return;
        event.preventDefault();
        setSidebarCollapsed((collapsed) => !collapsed);
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      if (
        isTextInputElement(event.target) ||
        document.querySelector('dialog[open]')
      )
        return;
      if (event.code === 'Comma') {
        event.preventDefault();
        setPaletteSuppressRestore(true);
        setPaletteOpen(false);
        setInboxOpen(false);
        if (state.activeTabId === 'settings') {
          if (canNavigateBack(navHistory)) handleNavBack();
          else dispatch({ type: 'ACTIVATE_TAB', tabId: 'library' });
        } else {
          dispatch({ type: 'ACTIVATE_TAB', tabId: 'settings' });
        }
        return;
      }
      if (event.code === 'Digit0') {
        event.preventDefault();
        setPaletteSuppressRestore(true);
        setPaletteOpen(false);
        setInboxOpen(false);
        dispatch({ type: 'ACTIVATE_TAB', tabId: 'library' });
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setPaletteSuppressRestore(true);
        setPaletteOpen(false);
        setInboxOpen(false);
        handleNavBack();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setPaletteSuppressRestore(true);
        setPaletteOpen(false);
        setInboxOpen(false);
        handleNavForward();
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => {
      window.removeEventListener('keydown', handleGlobalShortcut);
    };
  }, [
    dispatch,
    handleNavBack,
    handleNavForward,
    navHistory,
    state.activeTabId,
  ]);

  const active = state.sessions.find(
    (session) => session.id === state.activeTabId,
  );

  const createSession = useCallback(
    (project: ProjectSummary, draft?: string, onCreated?: () => void): void => {
      void pioneerStore
        .createThread(project, {
          initialDraft: draft,
          autoSend: Boolean(draft?.trim()),
        })
        .then(() => {
          onCreated?.();
        })
        .catch((error: unknown) => {
          pushToast(
            error instanceof Error ? error.message : '创建会话失败',
            'warn',
          );
        });
    },
    [pushToast],
  );

  const openInspectorPanel = useCallback(
    (sessionId: SessionId, panel: PanelId): void => {
      inspectorUiStore.focusPanel(sessionId, panel);
      dispatch({ type: 'SHOW_PANEL', id: sessionId, panel });
    },
    [dispatch],
  );

  const toggleInspectorFromPalette = useCallback(
    (sessionId: SessionId): void => {
      const session = state.sessions.find((item) => item.id === sessionId);
      if (!session) return;
      const openOptional = session.dock.columns
        .flat()
        .filter(
          (panel): panel is PanelId =>
            panel !== 'conversation' && !session.dock.hidden.includes(panel),
        );
      const ui = inspectorUiStore.get(sessionId);
      if (openOptional.length > 0) {
        inspectorUiStore.setCollapsed(sessionId, !ui.collapsed);
      } else {
        inspectorUiStore.setCollapsed(sessionId, false);
        dispatch({ type: 'SHOW_PANEL', id: sessionId, panel: ui.lastPanel });
      }
    },
    [dispatch, state.sessions],
  );

  return (
    <main aria-label="Pioneer 工作区" className="app-shell session-shell">
      <div className="app-content">
        {snapshot.phase === 'ready' ? (
          <>
            <SessionTabStrip
              state={state}
              dispatch={dispatch}
              collapsed={sidebarCollapsed}
              onToggleCollapse={() => {
                setSidebarCollapsed((collapsed) => !collapsed);
              }}
              canGoBack={canNavigateBack(navHistory)}
              canGoForward={canNavigateForward(navHistory)}
              onNavBack={handleNavBack}
              onNavForward={handleNavForward}
              projects={snapshot.projects}
              readOnlyProjectIds={state.readOnlyProjectIds ?? []}
              pinnedProjectIds={state.pinnedProjectIds ?? []}
              onCreateSession={createSession}
              onOpenCommandPalette={() => {
                setInboxOpen(false);
                setPaletteSuppressRestore(false);
                setPaletteOpen(true);
              }}
              inboxOpen={inboxOpen}
              attention={inbox.attention}
              onToggleInbox={() => {
                setPaletteSuppressRestore(false);
                setPaletteOpen(false);
                setInboxOpen((open) => !open);
              }}
            />
            <div
              className="app-main"
              data-sidebar-collapsed={sidebarCollapsed ? 'true' : 'false'}
            >
              {sidebarCollapsed ? (
                <button
                  type="button"
                  className="v22-sidebar-expand"
                  aria-label="展开侧栏"
                  title="展开侧栏 (Ctrl+B)"
                  onClick={() => {
                    setSidebarCollapsed(false);
                  }}
                >
                  <V22Icon name="sidebar" size={15} />
                </button>
              ) : null}
              {state.activeTabId === 'library' ? (
                <section
                  aria-labelledby="tab-library"
                  className="workspace-panel workspace-panel--home"
                  id="panel-library"
                  role="tabpanel"
                >
                  <ProjectLibrary
                    projects={snapshot.projects}
                    busy={snapshot.busy}
                    error={snapshot.error}
                    onAddProject={async () => {
                      const added =
                        await pioneerStore.addProjectViaNativeDialog();
                      if (added) {
                        pushToast(`已添加工作区 ${added.name}`, 'ok');
                      }
                    }}
                    onAddProjectPath={async (workspaceRoot, title) => {
                      const added = await pioneerStore.addProject(
                        workspaceRoot,
                        title,
                      );
                      pushToast(`已添加工作区 ${added.name}`, 'ok');
                    }}
                    onRefresh={() => pioneerStore.refreshAll()}
                    openIds={state.openSessionIds}
                    onCreateSession={createSession}
                    onOpenSession={(id) => {
                      dispatch({ type: 'OPEN_SESSION', id });
                    }}
                    onTogglePin={(project, pinned) => {
                      dispatch({
                        type: 'SET_PROJECT_PINNED',
                        projectId: project.id,
                        pinned,
                      });
                    }}
                    onToggleReadOnly={(project, readOnly) => {
                      dispatch({
                        type: 'SET_PROJECT_READ_ONLY',
                        projectId: project.id,
                        readOnly,
                      });
                    }}
                    pinnedProjectIds={state.pinnedProjectIds ?? []}
                    readOnlyProjectIds={state.readOnlyProjectIds ?? []}
                    sessions={state.sessions}
                    attention={inbox.attention}
                  />
                </section>
              ) : state.activeTabId === 'settings' ? (
                <section
                  aria-labelledby="tab-settings"
                  className="workspace-panel"
                  id="panel-settings"
                  role="tabpanel"
                >
                  <SettingsView settings={settings} />
                </section>
              ) : active ? (
                <section
                  aria-labelledby={`tab-${active.id}`}
                  className="workspace-panel session-host"
                  id={`panel-${active.id}`}
                  role="tabpanel"
                >
                  <SessionWorkbench
                    key={active.id}
                    session={active}
                    sourceSession={state.sessions.find(
                      (session) =>
                        session.id === active.branchOrigin?.sessionId,
                    )}
                    workspaceReadOnly={
                      state.readOnlyProjectIds?.includes(active.project.id) ??
                      false
                    }
                    sendShortcut={settings.preferences.sendShortcut}
                    onBranch={(sourceId) => {
                      void pioneerStore.forkThread(sourceId);
                      return true;
                    }}
                    dispatch={dispatch}
                  />
                </section>
              ) : null}
              <footer className="persistence-footer">
                <span className="save-status" role="status">
                  {snapshot.connectionStatus === 'connected'
                    ? '已连接 @pioneer/server'
                    : '正在重连控制面…'}
                </span>
                {snapshot.connectionStatus !== 'connected' &&
                onResetConnection ? (
                  <button
                    className="quiet-button"
                    type="button"
                    onClick={() => {
                      onResetConnection('已退出当前连接，请重新输入配对码');
                    }}
                  >
                    重新配对
                  </button>
                ) : null}
              </footer>
            </div>
            <InboxPopover
              open={inboxOpen}
              attention={inbox.attention}
              snoozed={inbox.snoozed}
              sidebarCollapsed={sidebarCollapsed}
              dispatch={dispatch}
              onClose={() => {
                setInboxOpen(false);
              }}
              onToast={pushToast}
            />
            <CommandPalette
              open={paletteOpen}
              suppressFocusRestore={paletteSuppressRestore}
              state={state}
              projects={snapshot.projects}
              readOnlyProjectIds={state.readOnlyProjectIds ?? []}
              sidebarCollapsed={sidebarCollapsed}
              canGoBack={canNavigateBack(navHistory)}
              canGoForward={canNavigateForward(navHistory)}
              onClose={(suppressRestore = false) => {
                if (suppressRestore) setPaletteSuppressRestore(true);
                setPaletteOpen(false);
              }}
              onToggleSidebar={() => {
                setSidebarCollapsed((collapsed) => !collapsed);
              }}
              onNavBack={handleNavBack}
              onNavForward={handleNavForward}
              onOpenSession={(id) => {
                dispatch({ type: 'OPEN_SESSION', id });
              }}
              onOpenTab={(tabId) => {
                dispatch({ type: 'ACTIVATE_TAB', tabId });
              }}
              onCreateSession={(project, onCreated) => {
                createSession(project, undefined, onCreated);
              }}
              onOpenInspectorPanel={openInspectorPanel}
              onToggleInspector={toggleInspectorFromPalette}
              currentTheme={settings.preferences.theme}
              onSetTheme={(theme) => {
                settings.updatePreferences({ theme });
              }}
              onToast={pushToast}
            />
            <Toasts toasts={toasts} onDismiss={dismissToast} />
          </>
        ) : snapshot.phase === 'connecting' ? (
          <p className="empty-state" role="status">
            正在连接 Pioneer 控制面服务…
          </p>
        ) : (
          <section className="empty-state recovery-state">
            <h1>
              {snapshot.phase === 'auth-required'
                ? '连接令牌已失效'
                : '无法连接控制面服务'}
            </h1>
            <p>
              {snapshot.error ??
                (snapshot.phase === 'auth-required'
                  ? '令牌已过期或失效，请重新输入配对码。'
                  : '请确认 @pioneer/server 正在运行。')}
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              {snapshot.phase === 'auth-required' && onResetConnection ? (
                <button
                  className="button button--primary"
                  type="button"
                  onClick={() => {
                    onResetConnection(
                      snapshot.error ?? '令牌已过期或失效，请重新输入配对码',
                    );
                  }}
                >
                  重新配对
                </button>
              ) : (
                <>
                  <button
                    className="button button--primary"
                    type="button"
                    onClick={() => {
                      void pioneerStore.bootstrap(
                        window.pioneerDesktop ? undefined : connection,
                      );
                    }}
                  >
                    重新连接
                  </button>
                  {onResetConnection ? (
                    <button
                      className="button"
                      type="button"
                      onClick={() => {
                        onResetConnection('请重新输入配对码以连接控制面');
                      }}
                    >
                      重新配对
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
};
