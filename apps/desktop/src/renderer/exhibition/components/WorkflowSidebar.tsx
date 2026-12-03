import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, Dispatch } from 'react';

import { getActiveView, type DemoAction } from '../engine/reducer';
import type {
  DemoPhase,
  DemoSession,
  DemoSpeed,
  DemoState,
  DemoWorkspace,
} from '../engine/types';
import { EXHIBITION_CORNER_BADGE_LABEL } from '../markers';
import { Icon } from './icons';

export interface WorkflowSidebarProps {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  inboxOpen: boolean;
  onToggleInbox: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings?: () => void;
}

export type SessionDotState =
  'permission' | 'running' | 'verify' | 'delivered' | 'stopped' | 'idle';

const PHASE_LABELS: Record<DemoPhase, string> = {
  empty: '空白线程',
  running: '运行中',
  permission: '等待授权',
  denied: '已拒绝',
  stopping: '停止中',
  stopped: '已停止',
  applied: '待验收',
  verifying: '验收中',
  verified: '已验收',
  delivered: '已交付',
};

export function sessionStatusView(session: DemoSession): {
  dot: SessionDotState;
  label: string;
} {
  if (session.phase === 'permission' || session.phase === 'denied') {
    return { dot: 'permission', label: PHASE_LABELS[session.phase] };
  }
  if (session.phase === 'running' || session.phase === 'stopping') {
    return { dot: 'running', label: PHASE_LABELS[session.phase] };
  }
  if (
    session.phase === 'verifying' ||
    (session.phase === 'applied' && session.needsYouReason !== null)
  ) {
    return { dot: 'verify', label: PHASE_LABELS[session.phase] };
  }
  if (session.phase === 'verified' || session.phase === 'delivered') {
    return {
      dot: 'delivered',
      label:
        session.phase === 'delivered' && session.deliveredVersion > 0
          ? `已交付 v${String(session.deliveredVersion)}`
          : PHASE_LABELS[session.phase],
    };
  }
  if (session.phase === 'stopped') {
    return { dot: 'stopped', label: PHASE_LABELS[session.phase] };
  }
  return { dot: 'idle', label: PHASE_LABELS[session.phase] };
}

export function sortWorkspacesForDisplay(
  workspaces: readonly DemoWorkspace[],
): DemoWorkspace[] {
  return [...workspaces].sort(
    (left, right) => Number(right.pinned) - Number(left.pinned),
  );
}

interface ThreadTreeNode {
  session: DemoSession;
  depth: number;
}

function buildThreadTree(sessions: readonly DemoSession[]): ThreadTreeNode[] {
  const byId = new Set(sessions.map((session) => session.id));
  const childrenByParent = new Map<string, DemoSession[]>();
  const roots: DemoSession[] = [];

  for (const session of sessions) {
    const parentId = session.branchOrigin?.sessionId;
    if (parentId !== undefined && byId.has(parentId)) {
      const siblings = childrenByParent.get(parentId);
      if (siblings) siblings.push(session);
      else childrenByParent.set(parentId, [session]);
    } else {
      roots.push(session);
    }
  }

  const ordered: ThreadTreeNode[] = [];
  const visited = new Set<string>();

  const walk = (session: DemoSession, depth: number): void => {
    if (visited.has(session.id)) return;
    visited.add(session.id);
    ordered.push({ session, depth: Math.min(depth, 2) });
    const children = childrenByParent.get(session.id) ?? [];
    for (const child of children) {
      walk(child, depth + 1);
    }
  };

  for (const root of roots) {
    walk(root, 0);
  }
  return ordered;
}

const SPEED_OPTIONS: readonly { id: DemoSpeed; label: string }[] = [
  { id: 'slow', label: '慢速 2.2x' },
  { id: 'normal', label: '标准 1.0x' },
  { id: 'fast', label: '快速 0.45x' },
];

export function WorkflowSidebar({
  state,
  dispatch,
  inboxOpen,
  onToggleInbox,
  onOpenCommandPalette,
  onOpenSettings,
}: WorkflowSidebarProps): React.JSX.Element | null {
  const [badgeOpen, setBadgeOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const badgePopoverRef = useRef<HTMLDivElement>(null);
  const badgeTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!badgeOpen) return undefined;
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        badgePopoverRef.current?.contains(target) === true ||
        badgeTriggerRef.current?.contains(target) === true
      ) {
        return;
      }
      setBadgeOpen(false);
      setConfirmReset(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setBadgeOpen(false);
        setConfirmReset(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [badgeOpen]);

  const sortedWorkspaces = useMemo(
    () => sortWorkspacesForDisplay(state.workspaces),
    [state.workspaces],
  );

  const sessionsByWorkspace = useMemo(() => {
    const grouped = new Map<string, ThreadTreeNode[]>();
    const raw = new Map<string, DemoSession[]>();
    for (const session of state.sessions) {
      const list = raw.get(session.workspaceId);
      if (list) list.push(session);
      else raw.set(session.workspaceId, [session]);
    }
    for (const [workspaceId, list] of raw) {
      grouped.set(workspaceId, buildThreadTree(list));
    }
    return grouped;
  }, [state.sessions]);

  if (state.sidebarCollapsed) {
    return null;
  }

  const activeView = getActiveView(state);
  const needsYouCount = state.sessions.filter(
    (session) =>
      session.needsYouReason !== null && session.snoozedUntil === null,
  ).length;

  const openPages = state.openPageIds.flatMap((pageId) => {
    const session = state.sessions.find((candidate) => candidate.id === pageId);
    return session ? [session] : [];
  });
  const showOpenPages = openPages.length > 1 || state.panes.length > 1;
  const isSplit = state.panes.length > 1;

  const openSettings = (): void => {
    if (onOpenSettings) onOpenSettings();
    else dispatch({ type: 'OPEN_VIEW', view: 'settings' });
  };

  return (
    <aside aria-label="工作区与线程侧栏" className="pi-sidebar">
      <header className="pi-sidebar__head">
        <span className="pi-mark">
          <svg
            aria-hidden="true"
            fill="none"
            height="16"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
            viewBox="0 0 16 16"
            width="16"
          >
            <rect height="11.5" rx="2.5" width="11.5" x="2.25" y="2.25" />
            <path d="M5.5 10.5V5.5h3a1.75 1.75 0 0 1 0 3.5h-3" />
            <circle
              cx="10.75"
              cy="10.75"
              fill="#b8492f"
              r="1.25"
              stroke="none"
            />
          </svg>
          <span>Pioneer</span>
        </span>
        <button
          aria-label="收起侧栏"
          className="pi-icon-btn"
          onClick={() => {
            dispatch({ type: 'TOGGLE_SIDEBAR' });
          }}
          title="收起侧栏 (Ctrl+B)"
          type="button"
        >
          <Icon name="sidebar" size={15} />
        </button>
        <button
          aria-label="新建线程"
          className="pi-icon-btn"
          onClick={() => {
            dispatch({
              type: 'CREATE_SESSION',
              workspaceId: state.selectedWorkspaceId,
            });
          }}
          title="新建线程 (Ctrl+N)"
          type="button"
        >
          <Icon name="compose" size={15} />
        </button>
      </header>

      <nav aria-label="主导航" className="pi-sidebar__nav">
        <button
          aria-current={activeView === 'library' ? 'page' : undefined}
          className="pi-row"
          onClick={() => {
            dispatch({ type: 'OPEN_VIEW', view: 'library' });
          }}
          type="button"
        >
          <Icon filled={activeView === 'library'} name="posters" size={15} />
          <span className="pi-row__label">海报墙</span>
          <span className="pi-kbd">
            <kbd>Alt</kbd>
            <kbd>0</kbd>
          </span>
        </button>
        <button className="pi-row" onClick={onOpenCommandPalette} type="button">
          <Icon name="command" size={15} />
          <span className="pi-row__label">命令面板</span>
          <span className="pi-kbd">
            <kbd>Ctrl</kbd>
            <kbd>K</kbd>
          </span>
        </button>
        <button
          aria-expanded={inboxOpen}
          className="pi-row"
          data-active={inboxOpen}
          data-inbox-trigger="true"
          onClick={onToggleInbox}
          type="button"
        >
          <Icon filled={inboxOpen} name="inbox" size={15} />
          <span className="pi-row__label">收件箱</span>
          {needsYouCount > 0 ? (
            <span
              className="pi-count"
              title={`${String(needsYouCount)} 项待处理`}
            >
              {String(needsYouCount)}
            </span>
          ) : null}
        </button>
      </nav>

      <div className="pi-sidebar__scroll">
        <section aria-label="工作区与线程树" className="pi-section">
          <div className="pi-section__title">
            <span>工作区与线程</span>
            <button
              aria-label="在当前工作区新建线程"
              className="pi-icon-btn"
              onClick={() => {
                dispatch({
                  type: 'CREATE_SESSION',
                  workspaceId: state.selectedWorkspaceId,
                });
              }}
              title="新建线程"
              type="button"
            >
              <Icon name="plus" size={13} />
            </button>
          </div>

          {sortedWorkspaces.map((workspace) => {
            const collapsed = state.collapsedWorkspaceIds.includes(
              workspace.id,
            );
            const nodes = sessionsByWorkspace.get(workspace.id) ?? [];
            return (
              <div className="pi-ws" key={workspace.id}>
                <div className="pi-ws__head">
                  <button
                    aria-expanded={!collapsed}
                    className="pi-ws__toggle"
                    onClick={() => {
                      dispatch({
                        type: 'TOGGLE_WORKSPACE_COLLAPSE',
                        workspaceId: workspace.id,
                      });
                    }}
                    type="button"
                  >
                    <Icon
                      className="pi-icon-chevron"
                      name="chevron-down"
                      size={13}
                    />
                    <span className="pi-row__label">{workspace.name}</span>
                    {workspace.readOnly ? (
                      <Icon
                        className="pi-ws__lock"
                        name="lock"
                        size={12}
                        title="只读工作区"
                      />
                    ) : null}
                  </button>
                  <div className="pi-ws__actions">
                    <button
                      aria-label={`在 ${workspace.name} 新建线程`}
                      className="pi-icon-btn"
                      onClick={() => {
                        dispatch({
                          type: 'CREATE_SESSION',
                          workspaceId: workspace.id,
                        });
                      }}
                      title="新建线程"
                      type="button"
                    >
                      <Icon name="plus" size={13} />
                    </button>
                  </div>
                </div>

                {!collapsed ? (
                  nodes.length === 0 ? (
                    <p className="pi-threads__empty">暂无线程</p>
                  ) : (
                    <ul className="pi-threads">
                      {nodes.map(({ session, depth }) => {
                        const paneIndex = state.panes.findIndex(
                          (pane) => pane.view === session.id,
                        );
                        const isActiveInPane = paneIndex >= 0;
                        const status = sessionStatusView(session);
                        const threadStyle =
                          depth > 0
                            ? ({ '--pi-depth': depth } as CSSProperties)
                            : undefined;
                        return (
                          <li
                            className="pi-thread"
                            data-active={isActiveInPane}
                            key={session.id}
                          >
                            <button
                              className="pi-thread__open"
                              onClick={() => {
                                dispatch({
                                  type: 'OPEN_VIEW',
                                  view: session.id,
                                });
                              }}
                              style={threadStyle}
                              title={`${session.title} · ${status.label}`}
                              type="button"
                            >
                              {depth > 0 ? (
                                <Icon
                                  className="pi-thread__branch"
                                  name="branch"
                                  size={12}
                                />
                              ) : null}
                              <span
                                aria-hidden="true"
                                className="pi-dot"
                                data-state={status.dot}
                              />
                              <span className="pi-thread__title">
                                {session.title}
                              </span>
                              {isSplit && isActiveInPane ? (
                                <span className="pi-thread__pane">
                                  {paneIndex === 0 ? '左' : '右'}
                                </span>
                              ) : null}
                            </button>
                            <div className="pi-thread__actions">
                              <button
                                aria-label={`在分屏打开 ${session.title}`}
                                className="pi-icon-btn"
                                onClick={() => {
                                  dispatch({
                                    type: 'OPEN_IN_SPLIT',
                                    view: session.id,
                                  });
                                }}
                                title="在分屏打开"
                                type="button"
                              >
                                <Icon name="split" size={13} />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )
                ) : null}
              </div>
            );
          })}
        </section>

        {showOpenPages ? (
          <section aria-label="已打开页面" className="pi-section">
            <div className="pi-section__title">
              <span>已打开页面</span>
              {isSplit ? (
                <button
                  aria-label="交换左右分屏"
                  className="pi-icon-btn"
                  onClick={() => {
                    dispatch({ type: 'SWAP_PANES' });
                  }}
                  title="交换左右分屏"
                  type="button"
                >
                  <Icon name="swap" size={13} />
                </button>
              ) : null}
            </div>
            <ul className="pi-pages">
              {openPages.map((session) => {
                const paneIndex = state.panes.findIndex(
                  (pane) => pane.view === session.id,
                );
                const pane =
                  paneIndex >= 0 ? state.panes[paneIndex] : undefined;
                const status = sessionStatusView(session);
                return (
                  <li
                    className="pi-thread"
                    data-active={pane !== undefined}
                    key={`open-${session.id}`}
                  >
                    <button
                      className="pi-thread__open"
                      onClick={() => {
                        if (pane !== undefined) {
                          dispatch({ type: 'FOCUS_PANE', paneId: pane.id });
                        } else {
                          dispatch({ type: 'OPEN_VIEW', view: session.id });
                        }
                      }}
                      title={session.title}
                      type="button"
                    >
                      <span
                        aria-hidden="true"
                        className="pi-dot"
                        data-state={status.dot}
                      />
                      <span className="pi-thread__title">{session.title}</span>
                      {isSplit && paneIndex >= 0 ? (
                        <span className="pi-thread__pane">
                          {paneIndex === 0 ? '左' : '右'}
                        </span>
                      ) : null}
                    </button>
                    <div className="pi-thread__actions">
                      <button
                        aria-label={`分屏对比 ${session.title}`}
                        className="pi-icon-btn"
                        onClick={() => {
                          dispatch({
                            type: 'OPEN_IN_SPLIT',
                            view: session.id,
                          });
                        }}
                        title="分屏对比"
                        type="button"
                      >
                        <Icon name="split" size={13} />
                      </button>
                      <button
                        aria-label={`关闭已打开页面 ${session.title}`}
                        className="pi-icon-btn"
                        onClick={() => {
                          dispatch({
                            type: 'CLOSE_OPEN_PAGE',
                            pageId: session.id,
                          });
                        }}
                        title="关闭页面"
                        type="button"
                      >
                        <Icon name="close" size={12} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>

      <footer className="pi-sidebar__foot">
        <button
          aria-current={activeView === 'settings' ? 'page' : undefined}
          className="pi-row"
          onClick={openSettings}
          type="button"
        >
          <Icon filled={activeView === 'settings'} name="settings" size={15} />
          <span className="pi-row__label">设置</span>
          <span className="pi-kbd">
            <kbd>Alt</kbd>
            <kbd>,</kbd>
          </span>
        </button>

        <button
          aria-expanded={badgeOpen}
          aria-haspopup="dialog"
          className="pi-badge"
          onClick={() => {
            setBadgeOpen((open) => !open);
            setConfirmReset(false);
          }}
          ref={badgeTriggerRef}
          title="演示速度与重置"
          type="button"
        >
          {EXHIBITION_CORNER_BADGE_LABEL}
        </button>
      </footer>

      {badgeOpen ? (
        <div
          aria-label="离线演示控制"
          className="pi-popover pi-badge-popover"
          ref={badgePopoverRef}
          role="dialog"
        >
          <div className="pi-popover__title">
            <span>离线演示引擎</span>
            <small>本地沙箱</small>
          </div>
          <p className="pi-popover__hint">
            流程由本地剧本驱动，零外网请求与真实进程。
          </p>
          <div aria-label="演示速度" className="pi-segment" role="group">
            {SPEED_OPTIONS.map((option) => (
              <button
                aria-pressed={state.demoSpeed === option.id}
                key={option.id}
                onClick={() => {
                  dispatch({ type: 'SET_DEMO_SPEED', speed: option.id });
                  setBadgeOpen(false);
                }}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="pi-popover__sep" />
          {confirmReset ? (
            <div className="pi-confirm" role="alert">
              <p>确定要将所有工作区、线程与剧本重置回初始状态吗？</p>
              <div className="pi-confirm__actions">
                <button
                  className="pi-btn"
                  data-tone="quiet"
                  onClick={() => {
                    setConfirmReset(false);
                  }}
                  type="button"
                >
                  取消
                </button>
                <button
                  className="pi-btn"
                  data-tone="danger"
                  onClick={() => {
                    dispatch({ type: 'RESET_ALL' });
                    setConfirmReset(false);
                    setBadgeOpen(false);
                  }}
                  type="button"
                >
                  确认重置
                </button>
              </div>
            </div>
          ) : (
            <button
              className="pi-row"
              onClick={() => {
                setConfirmReset(true);
              }}
              type="button"
            >
              <Icon name="reset" size={14} />
              <span className="pi-row__label">重置全部演示数据</span>
            </button>
          )}
        </div>
      ) : null}
    </aside>
  );
}
