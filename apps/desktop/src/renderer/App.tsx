import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectSummary } from '../shared/contracts/catalog';
import { Modal } from './components/Modal';
import { ProjectLibrary } from './components/ProjectLibrary';
import { SessionTabStrip } from './components/SessionTabStrip';
import { SessionWorkbench } from './components/SessionWorkbench';
import { SettingsView } from './components/SettingsView';
import { V22Icon } from './components/V22Primitives';
import { useCatalog } from './hooks/use-catalog';
import { useSessionState } from './hooks/use-session-state';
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [navHistory, setNavHistory] = useState<NavigationHistoryState>(() =>
    createNavigationHistory('library'),
  );
  const hydratedRef = useRef(false);
  const navStepRef = useRef(false);

  useEffect(() => {
    let current = true;
    void window.pioneer.settings
      .loadSettings()
      .then((snapshot) => {
        if (current)
          document.documentElement.dataset.motion = snapshot.preferences.motion;
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  const { state, dispatch } = sessions;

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
      if (event.isComposing) return;
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === 'KeyB'
      ) {
        if (isTextInputElement(event.target)) return;
        event.preventDefault();
        setSidebarCollapsed((collapsed) => !collapsed);
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      if (isTextInputElement(event.target)) return;
      if (event.code === 'Digit0') {
        event.preventDefault();
        dispatch({ type: 'ACTIVATE_TAB', tabId: 'library' });
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handleNavBack();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleNavForward();
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => {
      window.removeEventListener('keydown', handleGlobalShortcut);
    };
  }, [dispatch, handleNavBack, handleNavForward]);

  const active = state.sessions.find(
    (session) => session.id === state.activeTabId,
  );
  const saveCopy =
    sessions.saveStatus.status === 'error'
      ? '尚未保存到本机'
      : sessions.saveStatus.status === 'saving'
        ? '正在保存到本机…'
        : sessions.reloadHeld
          ? '已保存到本机，请再次刷新。'
          : '已保存到本机';
  const createSession = (project: ProjectSummary, draft?: string): void => {
    const id = `session:${crypto.randomUUID()}` as const;
    if (!dispatch({ type: 'CREATE_SESSION', id, project })) return;
    if (draft?.trim()) dispatch({ type: 'UPDATE_DRAFT', id, value: draft });
  };
  return (
    <main aria-label="Pioneer workspace" className="app-shell session-shell">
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
                    <p role="alert">保存失败。当前内容仍留在窗口里，请重试。</p>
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
          </>
        ) : sessions.phase === 'loading' ? (
          <p className="empty-state" role="status">
            正在读取本机会话…
          </p>
        ) : (
          <section className="empty-state recovery-state">
            <h1>无法读取会话记录</h1>
            <p>原始记录已保留，没有创建空记录覆盖它。</p>
            <p className="path-text">pioneer-session-state.json</p>
            <p>{sessions.loadError}</p>
            <button className="button" type="button" onClick={sessions.retry}>
              重试读取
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
              ? '正在保存最新会话，请稍候。'
              : '尚未确认保存，窗口尚未关闭。已开始的保存仍会完成。'}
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
                  不再重试并关闭
                </button>
              </>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </main>
  );
};
