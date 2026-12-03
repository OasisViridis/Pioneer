import { useMemo, useState } from 'react';
import type { Dispatch, SubmitEvent } from 'react';

import { SCENARIO_DEFINITIONS, type DemoAction } from '../engine/reducer';
import type {
  DemoPaneId,
  DemoSession,
  DemoState,
  DemoWorkspace,
} from '../engine/types';
import { CoverArt } from './CoverArt';
import { Icon } from './icons';
import { sessionStatusView, sortWorkspacesForDisplay } from './WorkflowSidebar';

export interface PosterWallHomeProps {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  paneId?: DemoPaneId;
}

function matchesSearch(text: string, query: string): boolean {
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = text.toLocaleLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function priorityOf(session: DemoSession): number {
  if (session.phase === 'permission' || session.phase === 'denied') return 0;
  if (session.needsYouReason !== null) return 1;
  if (session.phase === 'running' || session.phase === 'verifying') return 2;
  return 3;
}

export function PosterWallHome({
  state,
  dispatch,
  paneId,
}: PosterWallHomeProps): React.JSX.Element {
  const [draft, setDraft] = useState('');
  const query = state.libraryQuery;

  const sessionsByWorkspace = useMemo(() => {
    const map = new Map<string, DemoSession[]>();
    for (const session of state.sessions) {
      const list = map.get(session.workspaceId);
      if (list) list.push(session);
      else map.set(session.workspaceId, [session]);
    }
    return map;
  }, [state.sessions]);

  const workspaces = useMemo(() => {
    const filtered = state.workspaces.filter((workspace) => {
      const sessions = sessionsByWorkspace.get(workspace.id) ?? [];
      const haystack = [
        workspace.name,
        workspace.summary,
        workspace.pathLabel,
        workspace.branch,
        workspace.technologies.join(' '),
        ...sessions.map((session) => session.title),
      ].join(' ');
      return matchesSearch(haystack, query);
    });
    return sortWorkspacesForDisplay(filtered);
  }, [query, sessionsByWorkspace, state.workspaces]);

  const attentionSessions = useMemo(
    () =>
      state.sessions
        .filter(
          (session) =>
            session.needsYouReason !== null && session.snoozedUntil === null,
        )
        .sort((left, right) => priorityOf(left) - priorityOf(right)),
    [state.sessions],
  );

  const selected =
    workspaces.find(
      (workspace) => workspace.id === state.selectedWorkspaceId,
    ) ??
    state.workspaces.find(
      (workspace) => workspace.id === state.selectedWorkspaceId,
    ) ??
    workspaces[0] ??
    state.workspaces[0];

  const openLatestOrCreate = (workspace: DemoWorkspace): void => {
    dispatch({ type: 'SELECT_WORKSPACE', workspaceId: workspace.id });
    const sessions = sessionsByWorkspace.get(workspace.id) ?? [];
    const latest = sessions[sessions.length - 1];
    if (latest) {
      dispatch({
        type: 'OPEN_VIEW',
        view: latest.id,
        ...(paneId !== undefined ? { paneId } : {}),
      });
      return;
    }
    if (paneId !== undefined && paneId !== state.activePaneId) {
      dispatch({ type: 'FOCUS_PANE', paneId });
    }
    dispatch({ type: 'CREATE_SESSION', workspaceId: workspace.id });
  };

  const handleLaunchSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (paneId !== undefined && paneId !== state.activePaneId) {
      dispatch({ type: 'FOCUS_PANE', paneId });
    }
    dispatch({ type: 'SEND_MESSAGE', text });
    setDraft('');
  };

  const topAttention = attentionSessions[0];
  const topAttentionStatus = topAttention
    ? sessionStatusView(topAttention)
    : null;
  const showExpandButton =
    state.sidebarCollapsed &&
    (paneId === undefined || paneId === state.panes[0]?.id);

  return (
    <section aria-labelledby="pi-home-title" className="pi-home">
      <div className="pi-home__inner">
        <header className="pi-home__head">
          <div className="pi-home__title-row">
            {showExpandButton ? (
              <button
                aria-label="展开侧栏"
                className="pi-icon-btn"
                onClick={() => {
                  dispatch({ type: 'TOGGLE_SIDEBAR' });
                }}
                title="展开侧栏 (Ctrl+B)"
                type="button"
              >
                <Icon name="sidebar" size={16} />
              </button>
            ) : null}
            <h1 className="pi-home__title" id="pi-home-title">
              从哪个项目继续？
            </h1>
          </div>

          <label className="pi-search">
            <span className="pi-visually-hidden">搜索项目与线程</span>
            <Icon name="search" size={15} />
            <input
              aria-label="搜索项目与线程"
              onChange={(event) => {
                dispatch({
                  type: 'SET_LIBRARY_QUERY',
                  query: event.currentTarget.value,
                });
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.stopPropagation();
                  dispatch({ type: 'SET_LIBRARY_QUERY', query: '' });
                }
              }}
              placeholder="搜索项目或线程…"
              type="search"
              value={query}
            />
            {query ? (
              <button
                aria-label="清除搜索"
                className="pi-icon-btn"
                onClick={() => {
                  dispatch({ type: 'SET_LIBRARY_QUERY', query: '' });
                }}
                type="button"
              >
                <Icon name="close" size={13} />
              </button>
            ) : null}
          </label>
        </header>

        {topAttention && topAttentionStatus ? (
          <button
            className="pi-attention"
            onClick={() => {
              dispatch({
                type: 'OPEN_VIEW',
                view: topAttention.id,
                ...(paneId !== undefined ? { paneId } : {}),
              });
            }}
            type="button"
          >
            <span
              aria-hidden="true"
              className="pi-dot"
              data-state={topAttentionStatus.dot}
            />
            <span>
              {topAttention.title} · {topAttention.needsYouReason}
            </span>
            {attentionSessions.length > 1 ? (
              <span className="pi-attention__more">
                · 另 {String(attentionSessions.length - 1)} 项
              </span>
            ) : null}
          </button>
        ) : null}

        <ul aria-label="工作区海报墙" className="pi-wall">
          {workspaces.length === 0 ? (
            <li className="pi-wall__empty">
              没有匹配「{query.trim()}」的工作区或线程。
            </li>
          ) : (
            workspaces.map((workspace) => {
              const sessions = sessionsByWorkspace.get(workspace.id) ?? [];
              const latest = sessions[sessions.length - 1];
              const latestStatus = latest
                ? sessionStatusView(latest)
                : { dot: 'idle' as const, label: '新建线程' };
              const isSelected = selected?.id === workspace.id;
              return (
                <li
                  className="pi-poster"
                  data-selected={isSelected}
                  key={workspace.id}
                >
                  {workspace.pinned ? (
                    <span className="pi-poster__pin" title="已置顶">
                      <Icon filled name="pin" size={13} />
                    </span>
                  ) : null}

                  <div className="pi-poster__tools">
                    <button
                      aria-label={`在分屏打开 ${workspace.name}`}
                      className="pi-icon-btn"
                      disabled={latest === undefined}
                      onClick={() => {
                        if (!latest) return;
                        dispatch({
                          type: 'OPEN_IN_SPLIT',
                          view: latest.id,
                        });
                      }}
                      title={latest ? '在分屏打开' : '暂无可分屏线程'}
                      type="button"
                    >
                      <Icon name="split" size={14} />
                    </button>
                    <button
                      aria-label={`在 ${workspace.name} 新建线程`}
                      className="pi-icon-btn"
                      onClick={() => {
                        if (
                          paneId !== undefined &&
                          paneId !== state.activePaneId
                        ) {
                          dispatch({ type: 'FOCUS_PANE', paneId });
                        }
                        dispatch({
                          type: 'CREATE_SESSION',
                          workspaceId: workspace.id,
                        });
                      }}
                      title="新建线程"
                      type="button"
                    >
                      <Icon name="plus" size={14} />
                    </button>
                    <button
                      aria-label={
                        workspace.pinned
                          ? `取消置顶 ${workspace.name}`
                          : `置顶 ${workspace.name}`
                      }
                      aria-pressed={workspace.pinned}
                      className="pi-icon-btn"
                      onClick={() => {
                        dispatch({
                          type: 'TOGGLE_PIN_WORKSPACE',
                          workspaceId: workspace.id,
                        });
                      }}
                      title={workspace.pinned ? '取消置顶' : '置顶'}
                      type="button"
                    >
                      <Icon filled={workspace.pinned} name="pin" size={14} />
                    </button>
                  </div>

                  <button
                    aria-label={`${workspace.name}，${
                      sessions.length > 0
                        ? `${String(sessions.length)} 个线程`
                        : '点击新建线程'
                    }`}
                    className="pi-poster__hit"
                    onClick={() => {
                      openLatestOrCreate(workspace);
                    }}
                    type="button"
                  >
                    <div className="pi-poster__cover">
                      <CoverArt
                        accentSeed={workspace.pathLabel}
                        kind={workspace.kind}
                        name={workspace.name}
                      />
                    </div>
                    <div className="pi-poster__caption">
                      <div className="pi-poster__name">
                        <span>{workspace.name}</span>
                        {workspace.readOnly ? (
                          <Icon name="lock" size={13} title="只读工作区" />
                        ) : null}
                      </div>
                      <div className="pi-poster__meta">
                        <span
                          aria-hidden="true"
                          className="pi-dot"
                          data-state={latestStatus.dot}
                        />
                        <span>
                          {sessions.length > 0
                            ? `${String(sessions.length)} 个线程 · ${latestStatus.label}`
                            : '点击开始第一个线程'}
                        </span>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="pi-launch">
          <form className="pi-launch__bar" onSubmit={handleLaunchSubmit}>
            <select
              aria-label="选择发起任务的工作区"
              className="pi-launch__ws"
              onChange={(event) => {
                dispatch({
                  type: 'SELECT_WORKSPACE',
                  workspaceId: event.currentTarget.value,
                });
              }}
              value={selected?.id ?? state.selectedWorkspaceId}
            >
              {state.workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name}
                </option>
              ))}
            </select>
            <input
              aria-label="在新线程中直接发起任务"
              onChange={(event) => {
                setDraft(event.currentTarget.value);
              }}
              placeholder={
                selected?.readOnly === true
                  ? `在 ${selected.name} 中只读提问…`
                  : `在 ${selected?.name ?? '工作区'} 中直接发起任务…`
              }
              type="text"
              value={draft}
            />
            <button
              aria-label="发起新线程"
              className="pi-launch__send"
              disabled={!draft.trim()}
              title="发送并新建线程"
              type="submit"
            >
              <Icon name="arrow-up" size={16} />
            </button>
          </form>

          <div className="pi-launch__examples">
            <span>示例任务</span>
            {SCENARIO_DEFINITIONS.map((definition) => (
              <button
                className="pi-chip"
                key={definition.id}
                onClick={() => {
                  dispatch({
                    type: 'PLAY_SCENARIO',
                    scenarioId: definition.id,
                    ...(paneId !== undefined ? { paneId } : {}),
                  });
                }}
                title={definition.subtitle}
                type="button"
              >
                {definition.title}
              </button>
            ))}
          </div>
        </div>

        <p className="pi-home__foot">
          所有工作区、路径与运行过程均为离线演示数据，不访问本机真实仓库。
        </p>
      </div>
    </section>
  );
}
