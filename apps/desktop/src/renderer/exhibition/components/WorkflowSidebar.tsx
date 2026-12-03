import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, MouseEvent as ReactMouseEvent } from 'react';

import {
  SNOOZE_PRESET_LABELS,
  canGoBack,
  canGoForward,
  type DemoAction,
} from '../engine/reducer';
import type {
  DemoPhase,
  DemoSession,
  DemoSpeed,
  DemoState,
  DemoWorkspace,
} from '../engine/types';
import { EXHIBITION_CORNER_BADGE_LABEL } from '../markers';
import { Icon } from './icons';

export interface NewWindowTarget {
  view?: 'home' | 'thread';
  sessionId?: string;
}

export interface WorkflowSidebarProps {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  inboxOpen: boolean;
  onToggleInbox: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings: () => void;
  onOpenInNewWindow?: (target?: NewWindowTarget) => void;
}

export type SessionDotState =
  'permission' | 'running' | 'verify' | 'delivered' | 'stopped' | 'idle';

const PHASE_LABELS: Record<DemoPhase, string> = {
  empty: '空白',
  running: '运行中',
  permission: '待授权',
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
          ? `v${String(session.deliveredVersion)}`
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

function diffTotalsOf(session: DemoSession): { add: number; del: number } {
  let add = 0;
  let del = 0;
  for (const file of session.diffFiles) {
    add += file.additions;
    del += file.deletions;
  }
  return { add, del };
}

function matchesSidebarQuery(
  session: DemoSession,
  workspaceName: string,
  query: string,
): boolean {
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = [
    session.title,
    session.projectCode,
    session.envHostLabel,
    workspaceName,
  ]
    .join(' ')
    .toLocaleLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

const SPEED_OPTIONS: readonly { id: DemoSpeed; label: string }[] = [
  { id: 'slow', label: '慢速 2.2x' },
  { id: 'normal', label: '标准 1.0x' },
  { id: 'fast', label: '快速 0.45x' },
];

const QUICK_SNOOZE_PRESETS = SNOOZE_PRESET_LABELS.slice(0, 3);

interface SnoozeAnchor {
  sessionId: string;
  top: number;
  left: number;
}

interface ThreadCardProps {
  session: DemoSession;
  workspaceName: string;
  active: boolean;
  snoozeMenuOpen: boolean;
  hideWorkspaceName?: boolean;
  onOpen: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onOpenSnoozeMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onSettle: () => void;
  onOpenNewWindow?: () => void;
}

function ThreadCard({
  session,
  workspaceName,
  active,
  snoozeMenuOpen,
  hideWorkspaceName = false,
  onOpen,
  onOpenSnoozeMenu,
  onSettle,
  onOpenNewWindow,
}: ThreadCardProps): React.JSX.Element {
  const status = sessionStatusView(session);
  const diff = diffTotalsOf(session);
  const hasDiff = diff.add > 0 || diff.del > 0;

  return (
    <li
      className="pi-tcard"
      data-active={active}
      data-menu-open={snoozeMenuOpen}
    >
      <button
        aria-current={active ? 'true' : undefined}
        className="pi-tcard__hit"
        onClick={onOpen}
        title={`${session.title} · ${workspaceName} · ${status.label}（Shift+点击在新窗口打开）`}
        type="button"
      >
        <div className="pi-tcard__top">
          <span className="pi-pbadge">{session.projectCode}</span>
          {!hideWorkspaceName ? (
            <span className="pi-tcard__ws">{workspaceName}</span>
          ) : null}
          <span className="pi-tcard__time">{session.updatedAtLabel}</span>
        </div>

        <div className="pi-tcard__title">
          {session.branchOrigin ? (
            <Icon className="pi-tcard__branch" name="branch" size={12} />
          ) : null}
          <span>{session.title}</span>
        </div>

        <div className="pi-tcard__meta">
          <span className="pi-tcard__env">{session.envHostLabel}</span>
          {hasDiff ? (
            <span className="pi-diff-stat">
              <em className="pi-diff-add">+{String(diff.add)}</em>
              <em className="pi-diff-del">-{String(diff.del)}</em>
            </span>
          ) : null}
          <span className="pi-tcard__status">
            <span
              aria-hidden="true"
              className="pi-dot"
              data-state={status.dot}
            />
            <span>{status.label}</span>
          </span>
        </div>
      </button>

      <div className="pi-tcard__actions">
        <button
          aria-expanded={snoozeMenuOpen}
          aria-haspopup="menu"
          aria-label={`暂缓 ${session.title}`}
          className="pi-icon-btn"
          data-snooze-trigger="true"
          onClick={onOpenSnoozeMenu}
          title="暂缓"
          type="button"
        >
          <Icon name="clock" size={13} />
        </button>
        <button
          aria-label={`收尾 ${session.title}`}
          className="pi-icon-btn"
          onClick={onSettle}
          title="收尾归档"
          type="button"
        >
          <Icon name="check" size={13} />
        </button>
        <button
          aria-label={`在新窗口打开 ${session.title}`}
          className="pi-icon-btn"
          onClick={onOpenNewWindow}
          title="在新窗口打开"
          type="button"
        >
          <Icon name="external" size={13} />
        </button>
      </div>
    </li>
  );
}

export function WorkflowSidebar({
  state,
  dispatch,
  inboxOpen,
  onToggleInbox,
  onOpenCommandPalette,
  onOpenSettings,
  onOpenInNewWindow,
}: WorkflowSidebarProps): React.JSX.Element | null {
  const [badgeOpen, setBadgeOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [snoozeAnchor, setSnoozeAnchor] = useState<SnoozeAnchor | null>(null);
  const badgePopoverRef = useRef<HTMLDivElement>(null);
  const badgeTriggerRef = useRef<HTMLButtonElement>(null);
  const snoozePopoverRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (snoozeAnchor === null) return undefined;
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (snoozePopoverRef.current?.contains(target) === true) return;
      if (target.closest('[data-snooze-trigger="true"]') !== null) return;
      setSnoozeAnchor(null);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSnoozeAnchor(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [snoozeAnchor]);

  const workspaceMap = useMemo(() => {
    const map = new Map<string, DemoWorkspace>();
    for (const workspace of state.workspaces) {
      map.set(workspace.id, workspace);
    }
    return map;
  }, [state.workspaces]);

  const sortedWorkspaces = useMemo(
    () => sortWorkspacesForDisplay(state.workspaces),
    [state.workspaces],
  );

  const filteredSessions = useMemo(() => {
    const query = state.sidebarSearch;
    return state.sessions.filter((session) => {
      const wsName = workspaceMap.get(session.workspaceId)?.name ?? '';
      return matchesSidebarQuery(session, wsName, query);
    });
  }, [state.sessions, state.sidebarSearch, workspaceMap]);

  const activeSessions = useMemo(
    () =>
      filteredSessions.filter((session) => session.triageState === 'active'),
    [filteredSessions],
  );
  const snoozedSessions = useMemo(
    () =>
      filteredSessions.filter((session) => session.triageState === 'snoozed'),
    [filteredSessions],
  );
  const settledSessions = useMemo(
    () =>
      filteredSessions.filter((session) => session.triageState === 'settled'),
    [filteredSessions],
  );

  if (state.sidebarCollapsed) {
    return null;
  }

  const needsYouCount = state.sessions.filter(
    (session) =>
      session.triageState === 'active' && session.needsYouReason !== null,
  ).length;
  const visibleSettled = settledSessions.slice(0, state.settledVisibleLimit);
  const hiddenSettledCount = Math.max(
    0,
    settledSessions.length - visibleSettled.length,
  );
  const activeId = state.activeView === 'thread' ? state.activeSessionId : null;

  const openThreadOrWindow = (
    sessionId: string,
    event?: ReactMouseEvent<HTMLButtonElement>,
  ): void => {
    if (event?.shiftKey === true && onOpenInNewWindow) {
      onOpenInNewWindow({ view: 'thread', sessionId });
      return;
    }
    dispatch({ type: 'OPEN_THREAD', sessionId });
  };

  const triggerSnoozeMenu = (
    sessionId: string,
    event: ReactMouseEvent<HTMLButtonElement>,
  ): void => {
    event.stopPropagation();
    if (snoozeAnchor?.sessionId === sessionId) {
      setSnoozeAnchor(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setSnoozeAnchor({
      sessionId,
      top: Math.min(rect.bottom + 4, window.innerHeight - 160),
      left: Math.min(rect.left, window.innerWidth - 190),
    });
  };

  return (
    <aside aria-label="工作区与线程侧栏" className="pi-sidebar">
      <header className="pi-sidebar__head">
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
        <span className="pi-mark">
          <svg
            aria-hidden="true"
            fill="none"
            height="15"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
            viewBox="0 0 16 16"
            width="15"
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
        <div className="pi-sidebar__head-tools">
          <button
            aria-label="后退"
            className="pi-icon-btn"
            disabled={!canGoBack(state)}
            onClick={() => {
              dispatch({ type: 'NAV_BACK' });
            }}
            title="后退 (Alt+←)"
            type="button"
          >
            <Icon name="arrow-left" size={14} />
          </button>
          <button
            aria-label="前进"
            className="pi-icon-btn"
            disabled={!canGoForward(state)}
            onClick={() => {
              dispatch({ type: 'NAV_FORWARD' });
            }}
            title="前进 (Alt+→)"
            type="button"
          >
            <Icon name="arrow-right" size={14} />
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
            <Icon name="compose" size={14} />
          </button>
          <button
            aria-label="在新窗口打开"
            className="pi-icon-btn"
            onClick={() => {
              onOpenInNewWindow?.({ view: 'home' });
            }}
            title="在新窗口打开主页"
            type="button"
          >
            <Icon name="external" size={14} />
          </button>
        </div>
      </header>

      <nav aria-label="主导航" className="pi-sidebar__nav">
        <button
          aria-current={state.activeView === 'home' ? 'page' : undefined}
          className="pi-row"
          onClick={() => {
            dispatch({ type: 'GO_HOME' });
          }}
          type="button"
        >
          <Icon filled={state.activeView === 'home'} name="posters" size={15} />
          <span className="pi-row__label">主页</span>
          {needsYouCount > 0 ? (
            <span
              className="pi-home-pill"
              title={`${String(needsYouCount)} 项待处理`}
            >
              {String(needsYouCount)} 待处理
            </span>
          ) : null}
          <span className="pi-kbd">
            <kbd>Alt</kbd>
            <kbd>0</kbd>
          </span>
        </button>
      </nav>

      <div className="pi-sidebar__toolbar">
        <label className="pi-sidebar__search">
          <span className="pi-visually-hidden">搜索线程</span>
          <Icon name="search" size={13} />
          <input
            aria-label="搜索线程"
            onChange={(event) => {
              dispatch({
                type: 'SET_SIDEBAR_SEARCH',
                query: event.currentTarget.value,
              });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && state.sidebarSearch) {
                event.stopPropagation();
                dispatch({ type: 'SET_SIDEBAR_SEARCH', query: '' });
              }
            }}
            placeholder="搜索线程…"
            type="search"
            value={state.sidebarSearch}
          />
          {state.sidebarSearch ? (
            <button
              aria-label="清除搜索"
              className="pi-icon-btn"
              onClick={() => {
                dispatch({ type: 'SET_SIDEBAR_SEARCH', query: '' });
              }}
              type="button"
            >
              <Icon name="close" size={12} />
            </button>
          ) : null}
        </label>
        <button
          aria-label={
            state.sidebarGroupByProject
              ? '切换为混合收件箱视图'
              : '切换为按工作区分组'
          }
          aria-pressed={state.sidebarGroupByProject}
          className="pi-icon-btn"
          onClick={() => {
            dispatch({ type: 'TOGGLE_SIDEBAR_GROUPING' });
          }}
          title={
            state.sidebarGroupByProject ? '混合进行中列表' : '按工作区分组'
          }
          type="button"
        >
          <Icon filled={state.sidebarGroupByProject} name="layers" size={14} />
        </button>
        <button
          aria-label="快速新建线程"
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
          <Icon name="plus" size={14} />
        </button>
      </div>

      <div className="pi-sidebar__scroll">
        {!state.sidebarGroupByProject ? (
          <section aria-label="进行中线程" className="pi-section">
            <div className="pi-section__title">
              <span>进行中</span>
              <span className="pi-section__count">
                {String(activeSessions.length)}
              </span>
            </div>
            {activeSessions.length === 0 ? (
              <p className="pi-threads__empty">暂无进行中的线程</p>
            ) : (
              <ul className="pi-tcards">
                {activeSessions.map((session) => {
                  const workspace = workspaceMap.get(session.workspaceId);
                  return (
                    <ThreadCard
                      active={activeId === session.id}
                      key={session.id}
                      onOpen={(event) => {
                        openThreadOrWindow(session.id, event);
                      }}
                      onOpenNewWindow={() => {
                        onOpenInNewWindow?.({
                          view: 'thread',
                          sessionId: session.id,
                        });
                      }}
                      onOpenSnoozeMenu={(event) => {
                        triggerSnoozeMenu(session.id, event);
                      }}
                      onSettle={() => {
                        dispatch({
                          type: 'SETTLE_SESSION',
                          sessionId: session.id,
                        });
                      }}
                      session={session}
                      snoozeMenuOpen={snoozeAnchor?.sessionId === session.id}
                      workspaceName={workspace?.name ?? '工作区'}
                    />
                  );
                })}
              </ul>
            )}
          </section>
        ) : (
          <section aria-label="按工作区分组" className="pi-section">
            <div className="pi-section__title">
              <span>工作区与线程</span>
              <span className="pi-section__count">
                {String(activeSessions.length)}
              </span>
            </div>
            {sortedWorkspaces.map((workspace) => {
              const collapsed = state.collapsedWorkspaceIds.includes(
                workspace.id,
              );
              const groupSessions = activeSessions.filter(
                (session) => session.workspaceId === workspace.id,
              );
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
                      <span className="pi-section__count">
                        {String(groupSessions.length)}
                      </span>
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
                    groupSessions.length === 0 ? (
                      <p className="pi-threads__empty">暂无进行中线程</p>
                    ) : (
                      <ul className="pi-tcards">
                        {groupSessions.map((session) => (
                          <ThreadCard
                            active={activeId === session.id}
                            hideWorkspaceName
                            key={session.id}
                            onOpen={(event) => {
                              openThreadOrWindow(session.id, event);
                            }}
                            onOpenNewWindow={() => {
                              onOpenInNewWindow?.({
                                view: 'thread',
                                sessionId: session.id,
                              });
                            }}
                            onOpenSnoozeMenu={(event) => {
                              triggerSnoozeMenu(session.id, event);
                            }}
                            onSettle={() => {
                              dispatch({
                                type: 'SETTLE_SESSION',
                                sessionId: session.id,
                              });
                            }}
                            session={session}
                            snoozeMenuOpen={
                              snoozeAnchor?.sessionId === session.id
                            }
                            workspaceName={workspace.name}
                          />
                        ))}
                      </ul>
                    )
                  ) : null}
                </div>
              );
            })}
          </section>
        )}

        <div className="pi-triage-dock">
          {state.undoTriage !== null ? (
            <div className="pi-undo-bar" role="status">
              <span className="pi-undo-bar__label">
                {state.undoTriage.label}
              </span>
              <button
                className="pi-undo-bar__btn"
                onClick={() => {
                  dispatch({ type: 'UNDO_TRIAGE' });
                }}
                type="button"
              >
                撤回
              </button>
              <button
                aria-label="忽略撤回提示"
                className="pi-icon-btn"
                onClick={() => {
                  dispatch({ type: 'DISMISS_UNDO' });
                }}
                type="button"
              >
                <Icon name="close" size={11} />
              </button>
            </div>
          ) : null}

          <section aria-label="已暂缓" className="pi-triage-section">
            <button
              aria-expanded={state.snoozedSectionExpanded}
              className="pi-triage-head"
              onClick={() => {
                dispatch({ type: 'TOGGLE_SNOOZED_SECTION' });
              }}
              type="button"
            >
              <Icon className="pi-icon-chevron" name="chevron-down" size={12} />
              <span>已暂缓</span>
              <span className="pi-section__count">
                {String(snoozedSessions.length)}
              </span>
            </button>
            {state.snoozedSectionExpanded ? (
              snoozedSessions.length === 0 ? (
                <p className="pi-threads__empty">暂无暂缓线程</p>
              ) : (
                <ul className="pi-triage-list">
                  {snoozedSessions.map((session) => (
                    <li
                      className="pi-srow"
                      data-active={activeId === session.id}
                      key={session.id}
                    >
                      <button
                        className="pi-srow__hit"
                        onClick={(event) => {
                          openThreadOrWindow(session.id, event);
                        }}
                        title={`${session.title} · ${session.snoozeLabel ?? '1 小时后'}`}
                        type="button"
                      >
                        <span className="pi-pbadge">{session.projectCode}</span>
                        <span className="pi-srow__title">{session.title}</span>
                        <span className="pi-srow__due">
                          <Icon name="clock" size={11} />
                          <span>{session.snoozeLabel ?? '1 小时后'}</span>
                        </span>
                      </button>
                      <div className="pi-srow__actions">
                        <button
                          aria-label={`唤醒 ${session.title}`}
                          className="pi-srow__wake"
                          onClick={() => {
                            dispatch({
                              type: 'UNSNOOZE_SESSION',
                              sessionId: session.id,
                            });
                          }}
                          title="唤醒到进行中"
                          type="button"
                        >
                          唤醒
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </section>

          <section aria-label="已收尾" className="pi-triage-section">
            <button
              aria-expanded={state.settledSectionExpanded}
              className="pi-triage-head"
              onClick={() => {
                dispatch({ type: 'TOGGLE_SETTLED_SECTION' });
              }}
              type="button"
            >
              <Icon className="pi-icon-chevron" name="chevron-down" size={12} />
              <span>已收尾</span>
              <span className="pi-section__count">
                {String(settledSessions.length)}
              </span>
            </button>
            {state.settledSectionExpanded ? (
              settledSessions.length === 0 ? (
                <p className="pi-threads__empty">暂无已收尾线程</p>
              ) : (
                <>
                  <ul className="pi-triage-list">
                    {visibleSettled.map((session) => (
                      <li
                        className="pi-settled-row"
                        data-active={activeId === session.id}
                        key={session.id}
                      >
                        <button
                          className="pi-settled-row__hit"
                          onClick={(event) => {
                            openThreadOrWindow(session.id, event);
                          }}
                          title={`${session.title} · ${session.updatedAtLabel}`}
                          type="button"
                        >
                          <span className="pi-pbadge pi-pbadge--muted">
                            {session.projectCode}
                          </span>
                          <span className="pi-settled-row__title">
                            {session.title}
                          </span>
                          <span className="pi-settled-row__time">
                            {session.updatedAtLabel}
                          </span>
                        </button>
                        <div className="pi-settled-row__actions">
                          <button
                            aria-label={`重新打开 ${session.title}`}
                            className="pi-icon-btn"
                            onClick={() => {
                              dispatch({
                                type: 'UNSETTLE_SESSION',
                                sessionId: session.id,
                              });
                            }}
                            title="恢复到进行中"
                            type="button"
                          >
                            <Icon name="reset" size={12} />
                          </button>
                          <button
                            aria-label={`在新窗口打开 ${session.title}`}
                            className="pi-icon-btn"
                            onClick={() => {
                              onOpenInNewWindow?.({
                                view: 'thread',
                                sessionId: session.id,
                              });
                            }}
                            title="在新窗口打开"
                            type="button"
                          >
                            <Icon name="external" size={12} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {hiddenSettledCount > 0 ? (
                    <button
                      className="pi-settled-more"
                      onClick={() => {
                        dispatch({ type: 'EXPAND_SETTLED_LIST', step: 6 });
                      }}
                      type="button"
                    >
                      <Icon name="chevron-down" size={12} />
                      <span>再显示 {String(hiddenSettledCount)} 个</span>
                    </button>
                  ) : null}
                </>
              )
            ) : null}
          </section>
        </div>
      </div>

      <footer className="pi-sidebar__foot">
        <div className="pi-sidebar__foot-icons">
          <button
            aria-label="设置"
            className="pi-icon-btn"
            onClick={onOpenSettings}
            title="设置 (Alt+,)"
            type="button"
          >
            <Icon name="settings" size={15} />
          </button>
          <button
            aria-label="命令面板"
            className="pi-icon-btn"
            onClick={onOpenCommandPalette}
            title="命令面板 (Ctrl+K)"
            type="button"
          >
            <Icon name="command" size={15} />
          </button>
          <button
            aria-expanded={inboxOpen}
            aria-label="收件箱"
            className="pi-icon-btn pi-bell-btn"
            data-inbox-trigger="true"
            onClick={onToggleInbox}
            title={
              needsYouCount > 0
                ? `收件箱（${String(needsYouCount)} 项待处理）`
                : '收件箱'
            }
            type="button"
          >
            <Icon filled={inboxOpen} name="bell" size={15} />
            {needsYouCount > 0 ? (
              <span className="pi-bell-badge">{String(needsYouCount)}</span>
            ) : null}
          </button>
          <button
            aria-label="新建独立窗口"
            className="pi-icon-btn"
            onClick={() => {
              onOpenInNewWindow?.({ view: 'home' });
            }}
            title="新建独立窗口"
            type="button"
          >
            <Icon name="external" size={15} />
          </button>
        </div>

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

      {snoozeAnchor !== null ? (
        <div
          aria-label="选择暂缓时长"
          className="pi-popover pi-snooze-menu"
          ref={snoozePopoverRef}
          role="menu"
          style={{ top: snoozeAnchor.top, left: snoozeAnchor.left }}
        >
          <div className="pi-popover__title">
            <span>暂缓提醒</span>
          </div>
          {QUICK_SNOOZE_PRESETS.map((label) => (
            <button
              className="pi-row"
              key={label}
              onClick={() => {
                dispatch({
                  type: 'SNOOZE_SESSION',
                  sessionId: snoozeAnchor.sessionId,
                  snoozeLabel: label,
                });
                setSnoozeAnchor(null);
              }}
              role="menuitem"
              type="button"
            >
              <Icon name="clock" size={13} />
              <span className="pi-row__label">{label}</span>
            </button>
          ))}
        </div>
      ) : null}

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
