import { useMemo, useState } from 'react';
import type { Dispatch, SubmitEvent } from 'react';

import type { DemoAction } from '../engine/reducer';
import { SCENARIO_DEFINITIONS } from '../engine/scenarios';
import type {
  DemoPhase,
  DemoSession,
  DemoState,
  DemoWorkspace,
} from '../engine/types';
import { CoverArt } from './CoverArt';

import '../styles/exhibition.css';

export interface ExhibitionLibraryProps {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
}

type StatusTone = 'attention' | 'running' | 'done' | 'idle';

interface StatusView {
  label: string;
  tone: StatusTone;
}

const phaseLabels: Record<DemoPhase, string> = {
  empty: '空白会话',
  running: '运行中',
  permission: '等你允许',
  denied: '已拒绝',
  stopping: '停止中',
  stopped: '已停止',
  applied: '已应用',
  verifying: '待验收',
  verified: '已验收',
  delivered: '已交付',
};

function statusView(session: DemoSession): StatusView {
  if (session.needsYouReason !== null) {
    if (session.phase === 'verifying') {
      return { label: '待验收', tone: 'attention' };
    }
    if (session.phase === 'permission' || session.phase === 'denied') {
      return { label: '等你允许', tone: 'attention' };
    }
    return { label: '待处理', tone: 'attention' };
  }
  if (session.phase === 'running' || session.phase === 'verifying') {
    return { label: phaseLabels[session.phase], tone: 'running' };
  }
  if (
    session.phase === 'applied' ||
    session.phase === 'verified' ||
    session.phase === 'delivered'
  ) {
    return { label: phaseLabels[session.phase], tone: 'done' };
  }
  return { label: phaseLabels[session.phase], tone: 'idle' };
}

function initialOf(name: string): string {
  return Array.from(name.trim())[0] ?? 'P';
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function matchesSearch(text: string, query: string): boolean {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = text.toLocaleLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function weekdayLabel(): string {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(new Date());
}

function workspaceInitial(workspace: DemoWorkspace): string {
  return initialOf(workspace.name);
}

function sessionsOfWorkspace(
  state: DemoState,
  workspaceId: string,
): DemoSession[] {
  return state.sessions.filter(
    (session) => session.workspaceId === workspaceId,
  );
}

function latestSessionOf(
  state: DemoState,
  workspaceId: string,
): DemoSession | undefined {
  const sessions = sessionsOfWorkspace(state, workspaceId);
  return sessions[sessions.length - 1];
}

function priorityOf(session: DemoSession): number {
  if (session.needsYouReason !== null) return 0;
  if (session.phase === 'running') return 1;
  if (session.phase === 'verifying') return 2;
  return 3;
}

export function ExhibitionLibrary({
  state,
  dispatch,
}: ExhibitionLibraryProps): React.JSX.Element {
  const [quickDraft, setQuickDraft] = useState('');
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
    return [...filtered].sort(
      (left, right) => Number(right.pinned) - Number(left.pinned),
    );
  }, [query, sessionsByWorkspace, state.workspaces]);

  const pulse = useMemo(() => {
    const matchingIds = new Set(workspaces.map((workspace) => workspace.id));
    return state.sessions
      .filter(
        (session) =>
          matchingIds.has(session.workspaceId) &&
          (session.needsYouReason !== null ||
            session.phase === 'running' ||
            session.phase === 'verifying'),
      )
      .sort((left, right) => priorityOf(left) - priorityOf(right))
      .slice(0, 4);
  }, [state.sessions, workspaces]);

  const recent = useMemo(() => {
    return [...state.sessions]
      .reverse()
      .filter((session) => {
        const workspace = state.workspaces.find(
          (candidate) => candidate.id === session.workspaceId,
        );
        return matchesSearch(
          `${session.title} ${workspace?.name ?? ''}`,
          query,
        );
      })
      .slice(0, 4);
  }, [query, state.sessions, state.workspaces]);

  const selected =
    workspaces.find(
      (workspace) => workspace.id === state.selectedWorkspaceId,
    ) ?? workspaces[0];
  const selectedSessions = selected
    ? [...(sessionsByWorkspace.get(selected.id) ?? [])].reverse()
    : [];

  const openSession = (sessionId: string): void => {
    dispatch({ type: 'OPEN_SESSION', sessionId });
  };

  const openOrCreate = (workspace: DemoWorkspace): void => {
    const latest = latestSessionOf(state, workspace.id);
    if (latest) openSession(latest.id);
    else dispatch({ type: 'CREATE_SESSION', workspaceId: workspace.id });
  };

  const submitQuick = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!selected) return;
    const title = quickDraft.trim();
    dispatch({
      type: 'CREATE_SESSION',
      workspaceId: selected.id,
      ...(title ? { title } : {}),
    });
    setQuickDraft('');
  };

  return (
    <section
      aria-labelledby="exhibition-library-title"
      className="exhibition-library"
    >
      <header className="exhibition-library__masthead">
        <div className="exhibition-library__masthead-copy">
          <p className="exhibition-library__eyebrow">
            {weekdayLabel()} · 离线展示工作区 ·{' '}
            {String(state.workspaces.length)} 个项目
          </p>
          <h1
            className="exhibition-library__title"
            id="exhibition-library-title"
          >
            从哪个项目继续？
          </h1>
        </div>
        <label className="exhibition-library__search">
          <span className="exhibition-sr-only">搜索会话与工作区</span>
          <svg
            aria-hidden="true"
            className="exhibition-library__search-icon"
            fill="none"
            viewBox="0 0 20 20"
          >
            <circle
              cx="9"
              cy="9"
              r="5.5"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <line
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.4"
              x1="13.5"
              x2="17"
              y1="13.5"
              y2="17"
            />
          </svg>
          <input
            aria-label="搜索会话与工作区"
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
            placeholder="搜索会话与工作区…"
            type="search"
            value={query}
          />
          {query ? (
            <button
              aria-label="清除搜索"
              className="exhibition-library__search-clear"
              onClick={() => {
                dispatch({ type: 'SET_LIBRARY_QUERY', query: '' });
              }}
              type="button"
            >
              ×
            </button>
          ) : null}
        </label>
      </header>

      {pulse.length > 0 ? (
        <section aria-label="此刻" className="exhibition-library__pulse">
          <h2 className="exhibition-library__section-title">此刻</h2>
          <div className="exhibition-library__pulse-grid">
            {pulse.map((session) => {
              const workspace = state.workspaces.find(
                (candidate) => candidate.id === session.workspaceId,
              );
              const status = statusView(session);
              return (
                <button
                  className="exhibition-library__pulse-card"
                  data-tone={status.tone}
                  key={session.id}
                  onClick={() => {
                    openSession(session.id);
                  }}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className="exhibition-library__pulse-initial"
                    data-kind={workspace?.kind}
                  >
                    {workspace ? workspaceInitial(workspace) : 'P'}
                  </span>
                  <span className="exhibition-library__pulse-body">
                    <strong>{session.title}</strong>
                    <span className="exhibition-library__pulse-meta">
                      {workspace?.name ?? '未知工作区'} ·{' '}
                      {session.lastActivityLabel}
                    </span>
                  </span>
                  <span
                    className="exhibition-library__pulse-badge"
                    data-tone={status.tone}
                  >
                    {status.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <section
        aria-label="一键体验高光剧本"
        className="exhibition-library__trips"
      >
        <h2 className="exhibition-library__section-title">一键体验高光剧本</h2>
        <div className="exhibition-library__scenario-grid">
          {SCENARIO_DEFINITIONS.map((definition, index) => (
            <button
              className="exhibition-library__scenario"
              key={definition.id}
              onClick={() => {
                dispatch({ type: 'PLAY_SCENARIO', scenarioId: definition.id });
              }}
              type="button"
            >
              <span className="exhibition-library__scenario-index">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="exhibition-library__scenario-copy">
                <strong>{definition.title}</strong>
                <span>{definition.subtitle}</span>
              </span>
              <span className="exhibition-library__scenario-play">开演 →</span>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="工作区海报墙" className="exhibition-library__wall">
        <div className="exhibition-library__wall-header">
          <h2 className="exhibition-library__section-title">
            工作区 · {String(workspaces.length)}
          </h2>
          <span className="exhibition-library__hint">
            单击选中 · 双击进入最近会话
          </span>
        </div>
        {workspaces.length === 0 ? (
          <p className="exhibition-library__empty">
            没有匹配「{query.trim()}」的工作区或会话。试试更短的词。
          </p>
        ) : (
          <div
            aria-label="工作区精装封面"
            className="exhibition-library__poster-grid"
          >
            {workspaces.map((workspace) => {
              const sessions = sessionsByWorkspace.get(workspace.id) ?? [];
              const tones = Array.from(
                new Set(sessions.map((session) => statusView(session).tone)),
              );
              const isSelected = selected?.id === workspace.id;
              return (
                <article
                  className={
                    'exhibition-poster' +
                    (isSelected ? ' exhibition-poster--selected' : '')
                  }
                  key={workspace.id}
                >
                  <div className="exhibition-poster__frame">
                    <button
                      aria-label={`${workspace.name}，${String(
                        sessions.length,
                      )} 个会话`}
                      aria-pressed={isSelected}
                      className="exhibition-poster__open"
                      onClick={() => {
                        dispatch({
                          type: 'SELECT_WORKSPACE',
                          workspaceId: workspace.id,
                        });
                      }}
                      onDoubleClick={() => {
                        openOrCreate(workspace);
                      }}
                      type="button"
                    >
                      <span className="exhibition-poster__cover">
                        <CoverArt
                          accentSeed={workspace.pathLabel}
                          kind={workspace.kind}
                          name={workspace.name}
                        />
                      </span>
                      <span className="exhibition-poster__meta">
                        <span className="exhibition-poster__name">
                          <span className="exhibition-poster__label">
                            {workspace.name}
                          </span>
                          {workspace.readOnly ? (
                            <span className="exhibition-poster__lock">
                              <svg
                                aria-hidden="true"
                                fill="none"
                                viewBox="0 0 12 12"
                              >
                                <rect
                                  height="5"
                                  rx="1"
                                  stroke="currentColor"
                                  width="8"
                                  x="2"
                                  y="5.5"
                                />
                                <path
                                  d="M4 5.5V4a2 2 0 0 1 4 0v1.5"
                                  stroke="currentColor"
                                />
                              </svg>
                              只读
                            </span>
                          ) : null}
                        </span>
                        <span className="exhibition-poster__tags">
                          {workspace.technologies.slice(0, 2).map((tag) => (
                            <span className="exhibition-poster__tag" key={tag}>
                              {tag}
                            </span>
                          ))}
                        </span>
                        <span className="exhibition-poster__foot">
                          <span
                            aria-hidden="true"
                            className="exhibition-poster__dots"
                          >
                            {tones.map((tone) => (
                              <span
                                className="exhibition-poster__dot"
                                data-tone={tone}
                                key={tone}
                              />
                            ))}
                          </span>
                          <span>
                            {sessions.length > 0
                              ? `${String(sessions.length)} 个会话`
                              : '还没有会话'}
                          </span>
                        </span>
                      </span>
                    </button>
                    <button
                      aria-label={
                        workspace.pinned
                          ? `取消置顶 ${workspace.name}`
                          : `置顶 ${workspace.name}`
                      }
                      aria-pressed={workspace.pinned}
                      className="exhibition-poster__pin"
                      onClick={() => {
                        dispatch({
                          type: 'TOGGLE_PIN_WORKSPACE',
                          workspaceId: workspace.id,
                        });
                      }}
                      type="button"
                    >
                      {workspace.pinned ? '已置顶' : '置顶'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {selected ? (
        <div className="exhibition-library__detail-grid">
          <section
            aria-label={`${selected.name} 的详情`}
            className="exhibition-library__detail"
          >
            <header className="exhibition-library__detail-head">
              <div className="exhibition-library__detail-title">
                <h2>{selected.name}</h2>
                <p className="exhibition-library__path">{selected.pathLabel}</p>
              </div>
              <button
                aria-pressed={selected.readOnly}
                className="exhibition-quiet-button"
                onClick={() => {
                  dispatch({
                    type: 'TOGGLE_READONLY_WORKSPACE',
                    workspaceId: selected.id,
                  });
                }}
                type="button"
              >
                {selected.readOnly ? '只读工作区' : '设为只读'}
              </button>
            </header>
            <form className="exhibition-library__quick" onSubmit={submitQuick}>
              <input
                aria-label="新任务"
                onChange={(event) => {
                  setQuickDraft(event.currentTarget.value);
                }}
                placeholder={
                  selected.readOnly
                    ? `在 ${selected.name} 中提问（只读）…`
                    : `在 ${selected.name} 中开始新任务…`
                }
                value={quickDraft}
              />
              <button className="exhibition-primary-button" type="submit">
                新建会话
              </button>
            </form>
            <ul className="exhibition-library__session-list">
              {selectedSessions.length === 0 ? (
                <li className="exhibition-library__session-empty">
                  还没有会话。在上方写一句任务就能开始。
                </li>
              ) : (
                selectedSessions.map((session) => {
                  const status = statusView(session);
                  return (
                    <li key={session.id}>
                      <button
                        className="exhibition-library__session-item"
                        onClick={() => {
                          openSession(session.id);
                        }}
                        type="button"
                      >
                        <span
                          aria-hidden="true"
                          className="exhibition-library__session-dot"
                          data-tone={status.tone}
                        />
                        <span className="exhibition-library__session-title">
                          {session.title}
                        </span>
                        <span className="exhibition-library__session-state">
                          {status.label}
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </section>

          <aside
            aria-label="最近 · 全部项目"
            className="exhibition-library__recent"
          >
            <h2 className="exhibition-library__section-title">
              最近 · 全部项目
            </h2>
            <ul className="exhibition-library__session-list">
              {recent.length === 0 ? (
                <li className="exhibition-library__session-empty">
                  还没有最近的会话。
                </li>
              ) : (
                recent.map((session) => {
                  const workspace = state.workspaces.find(
                    (candidate) => candidate.id === session.workspaceId,
                  );
                  const status = statusView(session);
                  return (
                    <li key={session.id}>
                      <button
                        className="exhibition-library__session-item"
                        onClick={() => {
                          openSession(session.id);
                        }}
                        type="button"
                      >
                        <span
                          aria-hidden="true"
                          className="exhibition-library__session-dot"
                          data-tone={status.tone}
                        />
                        <span className="exhibition-library__session-title">
                          {session.title}
                        </span>
                        <span className="exhibition-library__session-state">
                          {workspace?.name ?? '未知工作区'}
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </aside>
        </div>
      ) : null}
    </section>
  );
}
