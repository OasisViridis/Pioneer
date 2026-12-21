import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { ProjectSummary } from '../../shared/contracts/catalog';
import type {
  Session,
  SessionId,
  SessionTabId,
  SessionTriageStatus,
  SessionWorkspaceState,
} from '../../shared/contracts/session-workspace';
import { matchesSearchTokens } from '../state/command-palette';
import { shouldIgnoreComposerShortcut } from '../state/composer-commands';
import {
  resolveBranchOrigin,
  type BranchOriginView,
} from '../state/session-branch-origin';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import {
  createTriageUndoSnapshot,
  groupSessionsByTriage,
  triageStatusOf,
  type TriageUndoSnapshot,
} from '../state/triage';
import {
  projectCoverKind,
  relativeTime,
  sessionStatusView,
} from './library-model';
import type { RealInboxEntry } from './V22Overlays';
import {
  V22_COVER_TINT,
  V22Icon,
  V22Mark,
  workspaceMonogram,
} from './V22Primitives';
import '../styles/session-tabs.css';

export interface SessionTabStripProps {
  state: SessionWorkspaceState;
  dispatch: Dispatch<SessionWorkspaceAction>;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onNavBack?: () => void;
  onNavForward?: () => void;
  projects?: readonly ProjectSummary[];
  readOnlyProjectIds?: readonly string[];
  pinnedProjectIds?: readonly string[];
  onCreateSession?: (project: ProjectSummary) => void;
  onOpenCommandPalette?: () => void;
  inboxOpen?: boolean;
  attention?: readonly RealInboxEntry[];
  inboxCount?: number;
  onToggleInbox?: () => void;
}

interface TabEntry {
  id: SessionTabId;
  label: string;
  project?: string;
  session?: Session;
  origin?: BranchOriginView | null;
}

interface UndoBannerState {
  snapshot: TriageUndoSnapshot;
  label: string;
}

const DEFAULT_SETTLED_LIMIT = 4;

function sortByRecency(sessions: readonly Session[]): Session[] {
  return [...sessions].sort(
    (left, right) =>
      (right.lastActivityAt ?? -1) - (left.lastActivityAt ?? -1) ||
      left.title.localeCompare(right.title),
  );
}

function isInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function SessionTabStrip({
  state,
  dispatch,
  collapsed = false,
  onToggleCollapse,
  canGoBack = false,
  canGoForward = false,
  onNavBack,
  onNavForward,
  projects = [],
  readOnlyProjectIds = [],
  pinnedProjectIds = [],
  onCreateSession,
  onOpenCommandPalette,
  inboxOpen = false,
  attention,
  inboxCount = 0,
  onToggleInbox,
}: SessionTabStripProps): React.JSX.Element | null {
  const elements = useRef(new Map<string, HTMLButtonElement>());
  const restoreFocus = useRef(false);
  const cancelRenameRef = useRef(false);
  const hintElement = useRef<HTMLDivElement>(null);

  const [focusedOrigin, setFocusedOrigin] = useState<SessionTabId | null>(null);
  const [hoveredOrigin, setHoveredOrigin] = useState<SessionTabId | null>(null);
  const [dismissedOrigin, setDismissedOrigin] = useState<SessionTabId | null>(
    null,
  );
  const [editingId, setEditingId] = useState<SessionId | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [groupByProject, setGroupByProject] = useState(false);
  const [collapsedProjectIds, setCollapsedProjectIds] = useState<string[]>([]);
  const [snoozedExpanded, setSnoozedExpanded] = useState(true);
  const [settledExpanded, setSettledExpanded] = useState(false);
  const [settledLimit, setSettledLimit] = useState(DEFAULT_SETTLED_LIMIT);
  const [undoBanner, setUndoBanner] = useState<UndoBannerState | null>(null);
  const [closedMenuOpen, setClosedMenuOpen] = useState(false);

  const openSessionSet = useMemo(
    () => new Set<SessionId>(state.openSessionIds),
    [state.openSessionIds],
  );
  const sessionById = useMemo(
    () => new Map(state.sessions.map((session) => [session.id, session])),
    [state.sessions],
  );
  const readOnlySet = useMemo(
    () => new Set(readOnlyProjectIds),
    [readOnlyProjectIds],
  );
  const pinnedSet = useMemo(
    () => new Set(pinnedProjectIds),
    [pinnedProjectIds],
  );

  const closedSessions = useMemo(() => {
    const closedIds = state.closedSessionIds ?? [];
    return closedIds
      .map((id) => sessionById.get(id))
      .filter((session): session is Session => session !== undefined)
      .slice(0, 5);
  }, [state.closedSessionIds, sessionById]);

  const tabs: TabEntry[] = useMemo(
    () => [
      { id: 'library', label: 'Library' },
      { id: 'settings', label: 'Settings' },
      ...state.openSessionIds.flatMap((id) => {
        const session = sessionById.get(id);
        if (!session) return [];
        const source = session.branchOrigin
          ? sessionById.get(session.branchOrigin.sessionId)
          : undefined;
        return [
          {
            id,
            label: session.title,
            project: session.project.name,
            session,
            origin: resolveBranchOrigin(session.branchOrigin, source),
          },
        ];
      }),
    ],
    [sessionById, state.openSessionIds],
  );

  const filteredSessions = useMemo(
    () =>
      state.sessions.filter((session) =>
        matchesSearchTokens(searchQuery, [
          session.title,
          session.project.name,
          workspaceMonogram(session.project.name),
          readOnlySet.has(session.project.id) ? '只读' : '本地工作区',
        ]),
      ),
    [readOnlySet, searchQuery, state.sessions],
  );

  const buckets = useMemo(() => {
    const grouped = groupSessionsByTriage(filteredSessions);
    return {
      active: sortByRecency(grouped.active),
      snoozed: sortByRecency(grouped.snoozed),
      settled: sortByRecency(grouped.settled),
    };
  }, [filteredSessions]);

  const pendingCount = attention ? attention.length : inboxCount;

  const groupedActive = useMemo(() => {
    const map = new Map<
      string,
      { project: ProjectSummary; items: Session[] }
    >();
    for (const session of buckets.active) {
      const existing = map.get(session.project.id);
      if (existing) existing.items.push(session);
      else
        map.set(session.project.id, {
          project: session.project,
          items: [session],
        });
    }
    return [...map.values()].sort(
      (left, right) =>
        Number(pinnedSet.has(right.project.id)) -
          Number(pinnedSet.has(left.project.id)) ||
        left.project.name.localeCompare(right.project.name),
    );
  }, [buckets.active, pinnedSet]);

  useLayoutEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    elements.current.get(state.activeTabId)?.focus();
  }, [state.activeTabId, state.openSessionIds]);

  useEffect(() => {
    const dismiss = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDismissedOrigin(hoveredOrigin ?? focusedOrigin);
        setClosedMenuOpen(false);
      }
    };
    window.addEventListener('keydown', dismiss);
    return () => {
      window.removeEventListener('keydown', dismiss);
    };
  }, [hoveredOrigin, focusedOrigin]);

  useEffect(() => {
    const shortcut = (event: globalThis.KeyboardEvent): void => {
      if (shouldIgnoreComposerShortcut(event) || isInputTarget(event.target))
        return;
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      if (!event.shiftKey && event.code === 'KeyW') {
        const activeTabId = state.activeTabId;
        if (activeTabId === 'library' || activeTabId === 'settings') return;
        event.preventDefault();
        restoreFocus.current = true;
        dispatch({ type: 'CLOSE_TAB', tabId: activeTabId });
        return;
      }
      if (event.shiftKey && event.code === 'KeyT') {
        const [mostRecent] = state.closedSessionIds ?? [];
        if (!mostRecent) return;
        event.preventDefault();
        dispatch({ type: 'OPEN_SESSION', id: mostRecent });
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => {
      window.removeEventListener('keydown', shortcut);
    };
  }, [dispatch, state.activeTabId, state.closedSessionIds]);

  const hintId = hoveredOrigin ?? focusedOrigin;
  const hintTab = tabs.find((tab) => tab.id === hintId);
  const hintText =
    hintTab?.origin?.kind === 'available'
      ? `来源：${hintTab.origin.title} · 第 ${String(hintTab.origin.messageIndex + 1)} 条消息`
      : '来源不可用';

  useLayoutEffect(() => {
    if (collapsed || !hintId || hintId === dismissedOrigin) return;
    const position = () => {
      const hint = hintElement.current;
      const anchor = elements.current.get(hintId);
      if (!hint) return;
      const strip = anchor?.closest('[role=tablist]');
      if (
        !anchor?.isConnected ||
        !strip ||
        !(
          document.activeElement === anchor ||
          anchor.matches(':hover') ||
          hint.matches(':hover')
        )
      ) {
        hint.style.visibility = 'hidden';
        return;
      }
      const rect = anchor.getBoundingClientRect();
      const stripRect = strip.getBoundingClientRect();
      const isFocusedAnchor = document.activeElement === anchor;
      if (
        !isFocusedAnchor &&
        (rect.right <= stripRect.left ||
          rect.left >= stripRect.right ||
          rect.bottom <= 0 ||
          rect.top >= window.innerHeight)
      ) {
        hint.style.visibility = 'hidden';
        return;
      }
      const width = Math.min(320, Math.max(0, window.innerWidth - 16));
      hint.style.width = `${String(width)}px`;
      hint.style.maxHeight = `${String(Math.max(24, window.innerHeight - 8))}px`;
      const height = hint.getBoundingClientRect().height;
      const left = Math.max(
        8,
        Math.min(rect.right + 8, window.innerWidth - width - 8),
      );
      const top = Math.max(
        4,
        Math.min(rect.top, window.innerHeight - height - 4),
      );
      hint.style.left = `${String(left)}px`;
      hint.style.top = `${String(top)}px`;
      hint.style.visibility = 'visible';
    };
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [collapsed, hintId, hintText, dismissedOrigin]);

  if (collapsed) return null;

  const activateTab = (id: SessionTabId): void => {
    dispatch({ type: 'ACTIVATE_TAB', tabId: id });
    elements.current.get(id)?.focus();
  };

  const openOrActivateSession = (session: Session): void => {
    if (openSessionSet.has(session.id)) {
      activateTab(session.id);
    } else {
      dispatch({ type: 'OPEN_SESSION', id: session.id });
    }
  };

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    id: SessionTabId,
  ): void => {
    if (editingId === id) return;
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    let target: number | undefined;
    if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = tabs.length - 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
      target = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowDown')
      target = (index + 1) % tabs.length;
    else if (event.key === 'F2' && id !== 'library' && id !== 'settings') {
      event.preventDefault();
      setEditingId(id);
      return;
    }
    const tab = target === undefined ? undefined : tabs[target];
    if (!tab) return;
    event.preventDefault();
    activateTab(tab.id);
  };

  const changeTriage = (
    session: Session,
    status: SessionTriageStatus,
    label: string,
  ): void => {
    if (triageStatusOf(session) === status) return;
    const snapshot = createTriageUndoSnapshot(session);
    dispatch({ type: 'SET_SESSION_TRIAGE', id: session.id, status });
    setUndoBanner({ snapshot, label });
  };

  const closeSessionTab = (session: Session, selected: boolean): void => {
    restoreFocus.current = selected;
    setFocusedOrigin((current) => (current === session.id ? null : current));
    setHoveredOrigin((current) => (current === session.id ? null : current));
    setDismissedOrigin((current) => (current === session.id ? null : current));
    setEditingId((current) => (current === session.id ? null : current));
    dispatch({ type: 'CLOSE_TAB', tabId: session.id });
  };

  const activeUndo =
    undoBanner && sessionById.has(undoBanner.snapshot.sessionId)
      ? undoBanner
      : null;
  const visibleSettled = buckets.settled.slice(0, settledLimit);
  const hiddenSettled = buckets.settled.length - visibleSettled.length;

  const defaultCreateProject =
    projects.find((project) => pinnedSet.has(project.id)) ?? projects[0];

  const renderActiveRow = (session: Session, hideWorkspace = false) => {
    const isOpenTab = openSessionSet.has(session.id);
    const selected = state.activeTabId === session.id;
    const isEditing = editingId === session.id;
    const isReadOnly = readOnlySet.has(session.project.id);
    const status = sessionStatusView(session);
    const tint = V22_COVER_TINT[projectCoverKind(session.project)];
    const source = session.branchOrigin
      ? sessionById.get(session.branchOrigin.sessionId)
      : undefined;
    const origin = resolveBranchOrigin(session.branchOrigin, source);
    const originDescriptionId = `tab-${session.id}-branch-description`;
    const hint =
      origin?.kind === 'available'
        ? `来源：${origin.title} · 第 ${String(origin.messageIndex + 1)} 条消息`
        : '来源不可用';

    return (
      <li key={session.id} className="v22-thread-row">
        <button
          type="button"
          id={isOpenTab ? `tab-${session.id}` : undefined}
          role={isOpenTab ? 'tab' : undefined}
          aria-controls={isOpenTab ? `panel-${session.id}` : undefined}
          aria-selected={isOpenTab ? selected : undefined}
          aria-label={session.title}
          aria-description={
            isOpenTab && !origin ? session.project.name : undefined
          }
          aria-describedby={origin ? originDescriptionId : undefined}
          tabIndex={isOpenTab ? (selected ? 0 : -1) : 0}
          className={
            'v22-thread-row__btn' +
            (selected ? ' v22-thread-row__btn--active' : '') +
            (!isOpenTab ? ' v22-thread-row__btn--closed' : '')
          }
          title={`${session.title} · ${session.project.name} · ${status.label}`}
          onClick={() => {
            openOrActivateSession(session);
          }}
          onDoubleClick={(event) => {
            event.preventDefault();
            setEditingId(session.id);
          }}
          onAuxClick={(event) => {
            if (event.button !== 1 || !isOpenTab) return;
            event.preventDefault();
            closeSessionTab(session, selected);
          }}
          onFocus={() => {
            if (origin && isOpenTab) {
              setDismissedOrigin(null);
              setFocusedOrigin(session.id);
            }
          }}
          onBlur={() => {
            setFocusedOrigin((current) =>
              current === session.id ? null : current,
            );
          }}
          onMouseEnter={() => {
            if (origin && isOpenTab) {
              setDismissedOrigin(null);
              setHoveredOrigin(session.id);
            }
          }}
          onMouseLeave={(event) => {
            const target = event.relatedTarget;
            if (!(
              target instanceof Element &&
              target.closest('[data-session-branch-hint]')
            )) {
              setHoveredOrigin((current) =>
                current === session.id ? null : current,
              );
            }
          }}
          onKeyDown={(event) => {
            if (isOpenTab) {
              handleTabKeyDown(event, session.id);
            } else if (event.key === 'F2') {
              event.preventDefault();
              setEditingId(session.id);
            }
          }}
          ref={(node) => {
            if (!isOpenTab) return;
            if (node) elements.current.set(session.id, node);
            else elements.current.delete(session.id);
          }}
        >
          <span className="v22-thread-row__meta">
            <span
              className="v22-ws-badge"
              style={
                {
                  '--v22-badge-bg': tint.bg,
                  '--v22-badge-ink': tint.ink,
                } as CSSProperties
              }
              aria-hidden="true"
            >
              {workspaceMonogram(session.project.name)}
            </span>
            {!hideWorkspace ? (
              <span className="v22-thread-row__ws">{session.project.name}</span>
            ) : null}
            <span className="v22-thread-row__time">
              {relativeTime(session.lastActivityAt)}
            </span>
          </span>

          {isEditing ? (
            <input
              aria-label="重命名标签"
              autoFocus
              className="v22-thread-row__rename"
              defaultValue={session.title}
              maxLength={48}
              onFocus={() => {
                cancelRenameRef.current = false;
              }}
              onClick={(event) => {
                event.stopPropagation();
              }}
              onBlur={(event) => {
                if (cancelRenameRef.current) {
                  cancelRenameRef.current = false;
                  setEditingId(null);
                  return;
                }
                const title = event.currentTarget.value.trim();
                if (title && title !== session.title) {
                  dispatch({
                    type: 'RENAME_SESSION',
                    id: session.id,
                    title,
                  });
                }
                setEditingId(null);
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (shouldIgnoreComposerShortcut(event.nativeEvent)) return;
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'Escape') {
                  event.preventDefault();
                  cancelRenameRef.current = true;
                  setEditingId(null);
                }
              }}
            />
          ) : (
            <span className="v22-thread-row__title">
              {origin ? (
                <V22Icon
                  name="fork"
                  size={11}
                  className="v22-thread-row__fork-icon"
                />
              ) : null}
              <span className="v22-thread-row__title-text">
                {session.title}
              </span>
              {origin ? (
                <span className="session-branch-badge" aria-hidden="true">
                  分支
                </span>
              ) : null}
            </span>
          )}

          <span className="v22-thread-row__footer">
            <span
              className={
                'v22-env-pill' + (isReadOnly ? ' v22-env-pill--readonly' : '')
              }
            >
              <V22Icon name={isReadOnly ? 'lock' : 'folder'} size={9} />
              {isReadOnly ? '只读' : '本地工作区'}
            </span>
            {!isOpenTab ? (
              <span className="v22-closed-pill">未打开</span>
            ) : null}
            <span className="v22-thread-row__status" data-tone={status.tone}>
              <span className="v22-status-dot" aria-hidden="true" />
              {status.label}
            </span>
          </span>

          {origin ? (
            <span id={originDescriptionId} className="sr-only">
              {session.project.name} · 分支 · {hint}
            </span>
          ) : null}
        </button>

        {!isEditing ? (
          <span className="v22-row-actions">
            <button
              type="button"
              className="v22-row-action"
              aria-label={`暂缓 ${session.title}`}
              title="暂缓"
              tabIndex={selected ? 0 : -1}
              onClick={(event) => {
                event.stopPropagation();
                changeTriage(session, 'snoozed', `已暂缓 ${session.title}`);
              }}
            >
              <V22Icon name="alarm" size={12} />
            </button>
            <button
              type="button"
              className="v22-row-action"
              aria-label={`收尾 ${session.title}`}
              title="收尾归档"
              tabIndex={selected ? 0 : -1}
              onClick={(event) => {
                event.stopPropagation();
                changeTriage(session, 'settled', `已收尾 ${session.title}`);
              }}
            >
              <V22Icon name="archive" size={12} />
            </button>
            {isOpenTab ? (
              <button
                type="button"
                aria-label={`Close ${session.title}`}
                className="tab-strip__close v22-row-action v22-row-close"
                tabIndex={selected ? 0 : -1}
                title="关闭标签"
                onClick={(event) => {
                  event.stopPropagation();
                  closeSessionTab(session, selected);
                }}
              >
                ×
              </button>
            ) : null}
          </span>
        ) : null}
      </li>
    );
  };

  return (
    <>
      <aside aria-label="工作区与线程侧栏" className="v22-sidebar">
        <header className="v22-sidebar__header">
          <button
            type="button"
            className="v22-icon-btn"
            aria-label="收起侧栏"
            title="收起侧栏 (Ctrl+B)"
            onClick={onToggleCollapse}
          >
            <V22Icon name="sidebar" size={15} />
          </button>
          <span className="v22-brand">
            <V22Mark size={16} />
            <span>Pioneer</span>
          </span>
          <span className="v22-spacer" />
          <button
            type="button"
            className="v22-icon-btn v22-icon-btn--sm"
            aria-label="后退"
            title="后退 (Alt+←)"
            disabled={!canGoBack}
            onClick={onNavBack}
          >
            <V22Icon name="left" size={14} />
          </button>
          <button
            type="button"
            className="v22-icon-btn v22-icon-btn--sm"
            aria-label="前进"
            title="前进 (Alt+→)"
            disabled={!canGoForward}
            onClick={onNavForward}
          >
            <V22Icon name="right" size={14} />
          </button>
          {defaultCreateProject && onCreateSession ? (
            <button
              type="button"
              className="v22-icon-btn v22-icon-btn--sm"
              aria-label="新建线程"
              title="新建线程"
              onClick={() => {
                onCreateSession(defaultCreateProject);
              }}
            >
              <V22Icon name="compose" size={14} />
            </button>
          ) : null}
        </header>

        <nav
          aria-label="Workspace sections"
          className="v22-sidebar__tablist"
          role="tablist"
        >
          <div className="v22-sidebar__primary-nav">
            <button
              ref={(node) => {
                if (node) elements.current.set('library', node);
                else elements.current.delete('library');
              }}
              id="tab-library"
              type="button"
              role="tab"
              aria-label="Library"
              aria-controls="panel-library"
              aria-selected={state.activeTabId === 'library'}
              tabIndex={state.activeTabId === 'library' ? 0 : -1}
              className={
                'v22-nav-btn' +
                (state.activeTabId === 'library' ? ' v22-nav-btn--active' : '')
              }
              onClick={() => {
                activateTab('library');
              }}
              onKeyDown={(event) => {
                handleTabKeyDown(event, 'library');
              }}
            >
              <V22Icon name="home" size={15} />
              <span>主页</span>
              <span className="v22-spacer" />
              {pendingCount > 0 ? (
                <span
                  className="v22-pending-pill"
                  title={`${String(pendingCount)} 个线程需要处理`}
                >
                  {pendingCount}
                </span>
              ) : null}
              <kbd className="v22-kbd">Alt 0</kbd>
            </button>
          </div>

          <div className="v22-sidebar__search-row">
            <label className="v22-sidebar-search">
              <V22Icon
                name="search"
                size={13}
                className="v22-sidebar-search__icon"
              />
              <input
                type="search"
                aria-label="搜索线程"
                placeholder="搜索线程"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.currentTarget.value);
                }}
                onKeyDown={(event) => {
                  if (shouldIgnoreComposerShortcut(event.nativeEvent)) return;
                  if (event.key === 'Escape' && searchQuery) {
                    event.stopPropagation();
                    setSearchQuery('');
                  }
                }}
              />
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="清除搜索"
                  className="v22-sidebar-search__clear"
                  onClick={() => {
                    setSearchQuery('');
                  }}
                >
                  <V22Icon name="x" size={10} />
                </button>
              ) : null}
            </label>
            <button
              type="button"
              className={
                'v22-icon-btn' + (groupByProject ? ' v22-icon-btn--active' : '')
              }
              aria-label="按工作区分组"
              aria-pressed={groupByProject}
              title={
                groupByProject
                  ? '当前：按工作区分组 · 切换为混排'
                  : '当前：混排 · 切换为按工作区分组'
              }
              onClick={() => {
                setGroupByProject((value) => !value);
              }}
            >
              <V22Icon name={groupByProject ? 'group' : 'list'} size={14} />
            </button>
          </div>

          <div className="v22-sidebar__buckets">
            <section aria-label="进行中线程">
              <h2 className="v22-bucket-heading">
                <span>进行中</span>
                <span className="v22-bucket-count">
                  {buckets.active.length}
                </span>
              </h2>
              {buckets.active.length === 0 ? (
                <p className="v22-bucket-empty">
                  {searchQuery ? '无匹配线程' : '暂无进行中线程'}
                </p>
              ) : groupByProject ? (
                groupedActive.map(({ project, items }) => {
                  const isCollapsed = collapsedProjectIds.includes(project.id);
                  const isReadOnly = readOnlySet.has(project.id);
                  return (
                    <div key={project.id} className="v22-ws-group">
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        className="v22-ws-group__head"
                        onClick={() => {
                          setCollapsedProjectIds((current) =>
                            current.includes(project.id)
                              ? current.filter((id) => id !== project.id)
                              : [...current, project.id],
                          );
                        }}
                      >
                        <V22Icon
                          name="chevron"
                          size={10}
                          className={
                            'v22-chevron' +
                            (isCollapsed ? '' : ' v22-chevron--open')
                          }
                        />
                        <span className="v22-ws-group__name">
                          {project.name}
                        </span>
                        {isReadOnly ? <V22Icon name="lock" size={10} /> : null}
                        <span className="v22-ws-group__count">
                          {items.length}
                        </span>
                      </button>
                      {!isCollapsed ? (
                        <ul className="v22-thread-list">
                          {items.map((session) =>
                            renderActiveRow(session, true),
                          )}
                        </ul>
                      ) : null}
                    </div>
                  );
                })
              ) : (
                <ul className="v22-thread-list">
                  {buckets.active.map((session) => renderActiveRow(session))}
                </ul>
              )}
            </section>

            <div className="v22-resting-buckets">
              {buckets.snoozed.length > 0 ? (
                <section aria-label="已暂缓">
                  <button
                    type="button"
                    aria-expanded={snoozedExpanded}
                    className="v22-section-toggle"
                    onClick={() => {
                      setSnoozedExpanded((value) => !value);
                    }}
                  >
                    <V22Icon
                      name="chevron"
                      size={10}
                      className={
                        'v22-chevron' +
                        (snoozedExpanded ? ' v22-chevron--open' : '')
                      }
                    />
                    <span>已暂缓</span>
                    <span className="v22-bucket-count">
                      {buckets.snoozed.length}
                    </span>
                  </button>
                  {snoozedExpanded ? (
                    <ul className="v22-resting-list">
                      {buckets.snoozed.map((session) => {
                        const isOpenTab = openSessionSet.has(session.id);
                        const selected = state.activeTabId === session.id;
                        const tint =
                          V22_COVER_TINT[projectCoverKind(session.project)];
                        return (
                          <li key={session.id} className="v22-resting-row">
                            <button
                              type="button"
                              id={isOpenTab ? `tab-${session.id}` : undefined}
                              role={isOpenTab ? 'tab' : undefined}
                              aria-controls={
                                isOpenTab ? `panel-${session.id}` : undefined
                              }
                              aria-selected={isOpenTab ? selected : undefined}
                              aria-label={session.title}
                              tabIndex={isOpenTab ? (selected ? 0 : -1) : 0}
                              className={
                                'v22-resting-row__btn' +
                                (selected
                                  ? ' v22-resting-row__btn--active'
                                  : '')
                              }
                              onClick={() => {
                                openOrActivateSession(session);
                              }}
                              onKeyDown={(event) => {
                                if (isOpenTab)
                                  handleTabKeyDown(event, session.id);
                              }}
                              ref={(node) => {
                                if (!isOpenTab) return;
                                if (node)
                                  elements.current.set(session.id, node);
                                else elements.current.delete(session.id);
                              }}
                            >
                              <span
                                className="v22-ws-badge"
                                style={
                                  {
                                    '--v22-badge-bg': tint.bg,
                                    '--v22-badge-ink': tint.ink,
                                  } as CSSProperties
                                }
                                aria-hidden="true"
                              >
                                {workspaceMonogram(session.project.name)}
                              </span>
                              <span className="v22-resting-row__title">
                                {session.title}
                              </span>
                            </button>
                            <span className="v22-resting-row__hint">
                              <V22Icon name="alarm" size={11} />
                              暂缓
                            </span>
                            <button
                              type="button"
                              aria-label={`恢复活跃 ${session.title}`}
                              className="v22-wake-btn"
                              onClick={(event) => {
                                event.stopPropagation();
                                changeTriage(
                                  session,
                                  'active',
                                  `已唤醒 ${session.title}`,
                                );
                              }}
                            >
                              现在唤醒
                            </button>
                            {isOpenTab ? (
                              <button
                                type="button"
                                aria-label={`Close ${session.title}`}
                                className="tab-strip__close v22-resting-close"
                                tabIndex={selected ? 0 : -1}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  closeSessionTab(session, selected);
                                }}
                              >
                                ×
                              </button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </section>
              ) : null}

              {buckets.settled.length > 0 ? (
                <section aria-label="已收尾">
                  <button
                    type="button"
                    aria-expanded={settledExpanded}
                    className="v22-section-toggle"
                    onClick={() => {
                      setSettledExpanded((value) => !value);
                    }}
                  >
                    <V22Icon
                      name="chevron"
                      size={10}
                      className={
                        'v22-chevron' +
                        (settledExpanded ? ' v22-chevron--open' : '')
                      }
                    />
                    <span>已收尾</span>
                    <span className="v22-bucket-count">
                      {buckets.settled.length}
                    </span>
                  </button>
                  {settledExpanded ? (
                    <ul className="v22-resting-list">
                      {visibleSettled.map((session) => {
                        const isOpenTab = openSessionSet.has(session.id);
                        const selected = state.activeTabId === session.id;
                        return (
                          <li
                            key={session.id}
                            className="v22-resting-row v22-resting-row--settled"
                          >
                            <button
                              type="button"
                              id={isOpenTab ? `tab-${session.id}` : undefined}
                              role={isOpenTab ? 'tab' : undefined}
                              aria-controls={
                                isOpenTab ? `panel-${session.id}` : undefined
                              }
                              aria-selected={isOpenTab ? selected : undefined}
                              aria-label={session.title}
                              tabIndex={isOpenTab ? (selected ? 0 : -1) : 0}
                              className={
                                'v22-resting-row__btn v22-resting-row__btn--settled' +
                                (selected
                                  ? ' v22-resting-row__btn--active'
                                  : '')
                              }
                              onClick={() => {
                                openOrActivateSession(session);
                              }}
                              onKeyDown={(event) => {
                                if (isOpenTab)
                                  handleTabKeyDown(event, session.id);
                              }}
                              ref={(node) => {
                                if (!isOpenTab) return;
                                if (node)
                                  elements.current.set(session.id, node);
                                else elements.current.delete(session.id);
                              }}
                            >
                              <V22Icon
                                name="check"
                                size={11}
                                className="v22-settled-check"
                              />
                              <span className="v22-resting-row__title">
                                {session.title}
                              </span>
                              <span className="v22-resting-row__time">
                                {relativeTime(session.lastActivityAt)}
                              </span>
                            </button>
                            <span className="v22-resting-actions">
                              <button
                                type="button"
                                aria-label={`重新打开线程 ${session.title}`}
                                title="移回进行中"
                                className="v22-row-action"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  changeTriage(
                                    session,
                                    'active',
                                    `已移回进行中 ${session.title}`,
                                  );
                                }}
                              >
                                <V22Icon name="undo" size={12} />
                              </button>
                              {isOpenTab ? (
                                <button
                                  type="button"
                                  aria-label={`Close ${session.title}`}
                                  className="tab-strip__close v22-row-action v22-row-close"
                                  tabIndex={selected ? 0 : -1}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    closeSessionTab(session, selected);
                                  }}
                                >
                                  ×
                                </button>
                              ) : null}
                            </span>
                          </li>
                        );
                      })}
                      {hiddenSettled > 0 ? (
                        <li>
                          <button
                            type="button"
                            className="v22-expand-settled"
                            onClick={() => {
                              setSettledLimit((limit) => limit + 5);
                            }}
                          >
                            展开更多 ({hiddenSettled})
                          </button>
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                </section>
              ) : null}
            </div>
          </div>

          {activeUndo ? (
            <div role="status" className="v22-undo-bar">
              <span className="v22-undo-bar__label">{activeUndo.label}</span>
              <button
                type="button"
                className="v22-undo-bar__btn"
                onClick={() => {
                  dispatch({
                    type: 'UNDO_TRIAGE',
                    snapshot: activeUndo.snapshot,
                  });
                  setUndoBanner(null);
                }}
              >
                撤回
              </button>
              <button
                type="button"
                aria-label="忽略撤回提示"
                className="v22-undo-bar__dismiss"
                onClick={() => {
                  setUndoBanner(null);
                }}
              >
                <V22Icon name="x" size={11} />
              </button>
            </div>
          ) : null}

          <footer className="v22-sidebar__footer">
            <button
              ref={(node) => {
                if (node) elements.current.set('settings', node);
                else elements.current.delete('settings');
              }}
              id="tab-settings"
              type="button"
              role="tab"
              aria-label="Settings"
              aria-controls="panel-settings"
              aria-selected={state.activeTabId === 'settings'}
              tabIndex={state.activeTabId === 'settings' ? 0 : -1}
              className={
                'v22-footer-tab' +
                (state.activeTabId === 'settings'
                  ? ' v22-footer-tab--active'
                  : '')
              }
              title="设置 (Alt+,)"
              onClick={() => {
                activateTab('settings');
              }}
              onKeyDown={(event) => {
                handleTabKeyDown(event, 'settings');
              }}
            >
              <V22Icon name="gear" size={15} />
              <span>设置</span>
            </button>
            {onOpenCommandPalette ? (
              <button
                type="button"
                className="v22-icon-btn"
                aria-label="命令面板"
                title="命令面板 (Ctrl+K)"
                onClick={onOpenCommandPalette}
              >
                <V22Icon name="command" size={14} />
              </button>
            ) : null}
            {onToggleInbox ? (
              <button
                type="button"
                data-inbox-anchor="true"
                className={
                  'v22-icon-btn v22-inbox-trigger' +
                  (inboxOpen ? ' v22-icon-btn--active' : '')
                }
                aria-label="收件箱"
                aria-haspopup="dialog"
                aria-expanded={inboxOpen}
                title="收件箱"
                onClick={onToggleInbox}
              >
                <V22Icon name="bell" size={14} />
                {pendingCount > 0 ? (
                  <span className="v22-inbox-badge">{pendingCount}</span>
                ) : null}
              </button>
            ) : null}
            <span className="v22-spacer" />
            {closedSessions.length > 0 ? (
              <div className="session-tabs-overflow">
                <button
                  aria-expanded={closedMenuOpen}
                  aria-haspopup="menu"
                  aria-label={`最近关闭：${String(closedSessions.length)} 个`}
                  className="quiet-button v22-closed-trigger"
                  onClick={() => {
                    setClosedMenuOpen((open) => !open);
                  }}
                  type="button"
                >
                  最近关闭 ({closedSessions.length})
                </button>
                {closedMenuOpen ? (
                  <div
                    aria-label="最近关闭的会话"
                    className="session-tabs-menu v22-closed-menu"
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setClosedMenuOpen(false);
                    }}
                    onMouseLeave={() => {
                      setClosedMenuOpen(false);
                    }}
                    role="menu"
                  >
                    <p>最近关闭 (Alt+Shift+T)</p>
                    {closedSessions.map((session) => (
                      <button
                        aria-label={`重新打开 ${session.title}`}
                        key={session.id}
                        onClick={() => {
                          dispatch({ type: 'OPEN_SESSION', id: session.id });
                          setClosedMenuOpen(false);
                        }}
                        role="menuitem"
                        type="button"
                      >
                        重新打开 {session.title}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </footer>
        </nav>
      </aside>

      {hintId && hintId !== dismissedOrigin && hintTab?.origin
        ? createPortal(
            <div
              aria-hidden="true"
              className="session-branch-hint"
              data-session-branch-hint={hintId}
              ref={hintElement}
              onMouseEnter={() => {
                setHoveredOrigin(hintId);
              }}
              onMouseLeave={(event) => {
                if (!(
                  event.relatedTarget instanceof Node &&
                  elements.current.get(hintId)?.contains(event.relatedTarget)
                )) {
                  setHoveredOrigin((current) =>
                    current === hintId ? null : current,
                  );
                }
              }}
            >
              {hintText}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
