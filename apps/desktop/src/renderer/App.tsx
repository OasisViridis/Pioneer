import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectSummary } from '../shared/contracts/catalog';
import type { PanelId, SessionId } from '../shared/contracts/session-workspace';
import { Modal } from './components/Modal';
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
import { useCatalog } from './hooks/use-catalog';
import { useSessionState } from './hooks/use-session-state';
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
import { runViews } from './state/run-view-instance';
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

export const App = (): React.JSX.Element => {
  const catalog = useCatalog();
  const sessions = useSessionState(window.pioneer);
  const settings = useSettings();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteSuppressRestore, setPaletteSuppressRestore] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [toasts, setToasts] = useState<V22Toast[]>([]);
  const [, setRunTick] = useState(0);
  const [navHistory, setNavHistory] = useState<NavigationHistoryState>(() =>
    createNavigationHistory('library'),
  );
  const hydratedRef = useRef(false);
  const navStepRef = useRef(false);
  const toastTimersRef = useRef(new Map<string, number>());

  useEffect(() => {
    return runViews.subscribe(() => {
      setRunTick((tick) => tick + 1);
    });
  }, []);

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

  const { state, dispatch } = sessions;

  const inbox = buildPrioritizedInbox(state.sessions, (sessionId) =>
    runViews.get(sessionId),
  );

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
    if (sessions.phase !== 'ready') {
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
  }, [sessions.phase, state.activeTabId, validNavTargets]);

  const navigateToTarget = useCallback(
    (target: NavigationTarget): void => {
      if (target === state.activeTabId) return;
      const dispatched =
        target === 'library' ||
        target === 'settings' ||
        state.openSessionIds.includes(target)
          ? dispatch({ type: 'ACTIVATE_TAB', tabId: target })
          : dispatch({ type: 'OPEN_SESSION', id: target });
      if (dispatched) navStepRef.current = true;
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
  const saveCopy =
    sessions.saveStatus.status === 'error'
      ? '保存失败'
      : sessions.saveStatus.status === 'saving'
        ? '保存中…'
        : sessions.reloadHeld
          ? '已保存，请重新刷新'
          : '已保存';
  const createSession = useCallback(
    (project: ProjectSummary, draft?: string): void => {
      const id = `session:${crypto.randomUUID()}` as const;
      if (!dispatch({ type: 'CREATE_SESSION', id, project })) return;
      if (draft?.trim()) dispatch({ type: 'UPDATE_DRAFT', id, value: draft });
    },
    [dispatch],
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
      <div className="app-content" inert={sessions.closePhase !== null}>
        {sessions.phase === 'ready' ? (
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
              projects={catalog.result?.projects ?? []}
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
                    {...catalog}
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
                  <SettingsView
                    chooseRoot={catalog.chooseRoot}
                    busy={catalog.busy}
                    error={catalog.error}
                    rootPath={catalog.result?.rootPath ?? null}
                    settings={settings}
                    stale={catalog.stale}
                    warnings={catalog.result?.warnings ?? []}
                  />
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
                    onBranch={(sourceId, messageIndex) =>
                      dispatch({
                        type: 'BRANCH_FROM_MESSAGE',
                        id: `session:${crypto.randomUUID()}`,
                        sourceId,
                        messageIndex,
                      })
                    }
                    dispatch={dispatch}
                    saveStatus={sessions.saveStatus}
                  />
                </section>
              ) : null}
              <footer className="persistence-footer">
                <span className="save-status" role="status">
                  {saveCopy}
                </span>
                {sessions.saveStatus.status === 'error' ? (
                  <>
                    <p role="alert">保存失败，内容仍在当前窗口中。</p>
                    <button
                      type="button"
                      className="quiet-button"
                      onClick={sessions.retry}
                    >
                      重试保存
                    </button>
                  </>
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
              projects={catalog.result?.projects ?? []}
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
              onCreateSession={createSession}
              onOpenInspectorPanel={openInspectorPanel}
              onToggleInspector={toggleInspectorFromPalette}
              currentTheme={settings.preferences?.theme ?? 'light'}
              onSetTheme={
                settings.preferences !== null
                  ? (theme) => {
                      settings.updatePreferences({ theme });
                    }
                  : undefined
              }
              onToast={pushToast}
            />
            <Toasts toasts={toasts} onDismiss={dismissToast} />
          </>
        ) : sessions.phase === 'loading' ? (
          <p className="empty-state" role="status">
            正在加载会话…
          </p>
        ) : (
          <section className="empty-state recovery-state">
            <h1>读取会话失败</h1>
            <p>原文件未改动，可排查后重试。</p>
            <p className="path-text">pioneer-session-state.json</p>
            <p>{sessions.loadError}</p>
            <button className="button" type="button" onClick={sessions.retry}>
              重试
            </button>
          </section>
        )}
      </div>
      {sessions.closePhase !== null ? (
        <Modal
          title="关闭前保存会话"
          dismissible={false}
          onClose={sessions.cancelClose}
        >
          <p>
            {sessions.closePhase === 'saving'
              ? '正在保存更改…'
              : '当前更改尚未保存，重试后即可关闭。'}
          </p>
          <div className="modal-actions">
            <button
              type="button"
              className="button"
              onClick={sessions.cancelClose}
            >
              继续使用
            </button>
            {sessions.closePhase === 'error' ? (
              <>
                <button
                  type="button"
                  className="button"
                  onClick={sessions.retryClose}
                >
                  重试保存并关闭
                </button>
                <button
                  type="button"
                  className="quiet-button"
                  onClick={sessions.discardAndClose}
                >
                  直接关闭
                </button>
              </>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </main>
  );
};
