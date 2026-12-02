import { useRef, useState } from 'react';
import type { Dispatch } from 'react';

import type { DemoAction } from '../engine/reducer';
import type { DemoSession, DemoState, DemoWorkspace } from '../engine/types';

import '../styles/exhibition.css';

export interface ExhibitionTitleBarProps {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  inboxOpen: boolean;
  onToggleInbox: () => void;
  onOpenCommandPalette: () => void;
}

type TabTone = 'attention' | 'running' | 'done' | 'idle';

function tabTone(session: DemoSession): TabTone {
  if (
    session.needsYouReason !== null ||
    session.phase === 'permission' ||
    session.phase === 'denied'
  ) {
    return 'attention';
  }
  if (
    session.phase === 'running' ||
    session.phase === 'verifying' ||
    session.phase === 'stopping'
  ) {
    return 'running';
  }
  if (
    session.phase === 'applied' ||
    session.phase === 'verified' ||
    session.phase === 'delivered'
  ) {
    return 'done';
  }
  return 'idle';
}

function initialOf(name: string): string {
  return Array.from(name.trim())[0] ?? 'P';
}

function workspaceFor(
  state: DemoState,
  session: DemoSession,
): DemoWorkspace | undefined {
  return state.workspaces.find(
    (workspace) => workspace.id === session.workspaceId,
  );
}

export function ExhibitionTitleBar({
  state,
  dispatch,
  inboxOpen,
  onToggleInbox,
  onOpenCommandPalette,
}: ExhibitionTitleBarProps): React.JSX.Element {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const cancelEditRef = useRef(false);
  const overflowRef = useRef<HTMLDetailsElement>(null);

  const openSessions = state.openSessionIds.flatMap((id) => {
    const session = state.sessions.find((candidate) => candidate.id === id);
    return session ? [session] : [];
  });
  const closedSessions = [...state.closedSessionIds].reverse().flatMap((id) => {
    const session = state.sessions.find((candidate) => candidate.id === id);
    return session ? [session] : [];
  });
  const needsYouCount = state.sessions.filter(
    (session) =>
      session.needsYouReason !== null && session.snoozedUntil === null,
  ).length;
  const overflowVisible =
    state.openSessionIds.length > 3 || state.closedSessionIds.length > 0;

  const beginEdit = (session: DemoSession): void => {
    cancelEditRef.current = false;
    setEditingId(session.id);
    setEditValue(session.title);
  };

  const closeOverflow = (): void => {
    if (overflowRef.current) overflowRef.current.open = false;
  };

  const commitEdit = (): void => {
    if (editingId === null) return;
    const title = editValue.trim();
    if (title) {
      dispatch({ type: 'RENAME_SESSION', sessionId: editingId, title });
    }
    setEditingId(null);
  };

  return (
    <header className="exhibition-titlebar">
      <div className="exhibition-titlebar__brand">
        <svg
          aria-hidden="true"
          className="exhibition-titlebar__brand-mark"
          fill="none"
          viewBox="0 0 28 28"
        >
          <rect
            height="22"
            rx="3"
            stroke="currentColor"
            strokeWidth="1.4"
            width="22"
            x="3"
            y="3"
          />
          <circle cx="11" cy="11" fill="currentColor" r="2.4" />
          <path
            d="M6 21 L12 13 L17 19 L21 15 L23 21 Z"
            fill="currentColor"
            fillOpacity="0.55"
          />
        </svg>
        <button
          aria-pressed={state.activeView === 'library'}
          className={
            'exhibition-titlebar__home' +
            (state.activeView === 'library'
              ? ' exhibition-titlebar__home--active'
              : '')
          }
          onClick={() => {
            dispatch({ type: 'SET_ACTIVE_VIEW', view: 'library' });
          }}
          title="返回工作区首页 (Alt+0)"
          type="button"
        >
          <span>工作区</span>
          <kbd className="exhibition-kbd">Alt+0</kbd>
        </button>
      </div>

      <div className="exhibition-titlebar__tabs" role="tablist">
        {openSessions.map((session) => {
          const workspace = workspaceFor(state, session);
          const active = state.activeView === session.id;
          const tone = tabTone(session);
          return (
            <div
              className="exhibition-tab"
              data-active={active}
              data-tone={tone}
              key={session.id}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  dispatch({
                    type: 'CLOSE_SESSION_TAB',
                    sessionId: session.id,
                  });
                }
              }}
            >
              {editingId === session.id ? (
                <form
                  className="exhibition-tab__edit"
                  onSubmit={(event) => {
                    event.preventDefault();
                    commitEdit();
                  }}
                >
                  <input
                    aria-label="会话名称"
                    autoFocus
                    maxLength={40}
                    onBlur={() => {
                      if (cancelEditRef.current) {
                        cancelEditRef.current = false;
                        return;
                      }
                      commitEdit();
                    }}
                    onChange={(event) => {
                      setEditValue(event.currentTarget.value);
                    }}
                    onFocus={(event) => {
                      event.currentTarget.select();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        cancelEditRef.current = true;
                        setEditingId(null);
                      }
                    }}
                    value={editValue}
                  />
                </form>
              ) : (
                <button
                  aria-selected={active}
                  className="exhibition-tab__activate"
                  onClick={() => {
                    dispatch({ type: 'OPEN_SESSION', sessionId: session.id });
                  }}
                  onDoubleClick={() => {
                    beginEdit(session);
                  }}
                  role="tab"
                  title="双击重命名"
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className="exhibition-tab__initial"
                    data-kind={workspace?.kind}
                  >
                    {workspace ? initialOf(workspace.name) : 'P'}
                  </span>
                  <span className="exhibition-tab__title">{session.title}</span>
                  <span
                    aria-hidden="true"
                    className="exhibition-tab__pulse"
                    data-tone={tone}
                  />
                  {workspace ? (
                    <span className="exhibition-tab__branch">
                      {workspace.branch}
                    </span>
                  ) : null}
                </button>
              )}
              <button
                aria-label={`关闭会话 ${session.title}`}
                className="exhibition-tab__close"
                onClick={() => {
                  dispatch({
                    type: 'CLOSE_SESSION_TAB',
                    sessionId: session.id,
                  });
                }}
                type="button"
              >
                ×
              </button>
            </div>
          );
        })}
        {overflowVisible ? (
          <details className="exhibition-titlebar__overflow" ref={overflowRef}>
            <summary
              aria-label="更多标签与最近关闭"
              className="exhibition-titlebar__overflow-button"
              title="更多标签与最近关闭 (Alt+Shift+T)"
            >
              ⋯
            </summary>
            <div className="exhibition-menu">
              <p className="exhibition-menu__label">打开的会话</p>
              {openSessions.map((session) => (
                <button
                  className="exhibition-menu__item"
                  key={`open-${session.id}`}
                  onClick={() => {
                    closeOverflow();
                    dispatch({
                      type: 'OPEN_SESSION',
                      sessionId: session.id,
                    });
                  }}
                  type="button"
                >
                  {session.title}
                </button>
              ))}
              <p className="exhibition-menu__label">最近关闭 (Alt+Shift+T)</p>
              {closedSessions.length === 0 ? (
                <p className="exhibition-menu__empty">还没有关闭的会话。</p>
              ) : (
                closedSessions.map((session) => (
                  <button
                    className="exhibition-menu__item"
                    key={`closed-${session.id}`}
                    onClick={() => {
                      closeOverflow();
                      dispatch({
                        type: 'OPEN_SESSION',
                        sessionId: session.id,
                      });
                    }}
                    type="button"
                  >
                    {session.title}
                  </button>
                ))
              )}
            </div>
          </details>
        ) : null}
        <button
          aria-label="新建会话"
          className="exhibition-titlebar__new"
          onClick={() => {
            dispatch({ type: 'CREATE_SESSION' });
          }}
          title="新建会话 (Alt+N)"
          type="button"
        >
          <span aria-hidden="true">+</span>
          <kbd className="exhibition-kbd">Alt+N</kbd>
        </button>
      </div>

      <div className="exhibition-titlebar__tools">
        <button
          aria-expanded={inboxOpen}
          aria-label={`收件箱，${String(needsYouCount)} 项待处理`}
          className={
            'exhibition-icon-button' +
            (inboxOpen ? ' exhibition-icon-button--active' : '')
          }
          onClick={onToggleInbox}
          title="收件箱"
          type="button"
        >
          <svg aria-hidden="true" fill="none" viewBox="0 0 20 20">
            <path
              d="M5 8a5 5 0 0 1 10 0c0 4 1.5 5 1.5 5H3.5S5 12 5 8Z"
              stroke="currentColor"
              strokeLinejoin="round"
              strokeWidth="1.3"
            />
            <path
              d="M8.2 15.5a1.9 1.9 0 0 0 3.6 0"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.3"
            />
          </svg>
          {needsYouCount > 0 ? (
            <span className="exhibition-titlebar__badge">
              {String(needsYouCount)}
            </span>
          ) : null}
        </button>
        <button
          aria-label="打开命令面板"
          className="exhibition-titlebar__command"
          onClick={onOpenCommandPalette}
          title="命令面板"
          type="button"
        >
          <svg aria-hidden="true" fill="none" viewBox="0 0 20 20">
            <path
              d="M11 3 5 11h4l-1 6 7-9h-4l1-5Z"
              stroke="currentColor"
              strokeLinejoin="round"
              strokeWidth="1.2"
            />
          </svg>
          <kbd className="exhibition-kbd">Ctrl+K</kbd>
        </button>
        <button
          aria-pressed={state.pet.visible}
          className={
            'exhibition-titlebar__pet' +
            (state.pet.visible ? ' exhibition-titlebar__pet--on' : '')
          }
          onClick={() => {
            dispatch({ type: 'TOGGLE_PET_VISIBLE' });
          }}
          title="显示或隐藏桌宠"
          type="button"
        >
          <span aria-hidden="true" className="exhibition-titlebar__pet-dot" />
          桌宠 {state.pet.visible ? '开' : '关'}
        </button>
        <button
          aria-label="设置"
          aria-pressed={state.activeView === 'settings'}
          className={
            'exhibition-icon-button' +
            (state.activeView === 'settings'
              ? ' exhibition-icon-button--active'
              : '')
          }
          onClick={() => {
            dispatch({ type: 'SET_ACTIVE_VIEW', view: 'settings' });
          }}
          title="设置 (Alt+,)"
          type="button"
        >
          <svg aria-hidden="true" fill="none" viewBox="0 0 20 20">
            <circle
              cx="10"
              cy="10"
              r="2.6"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <path
              d="M10 2.8v2M10 15.2v2M17.2 10h-2M4.8 10h-2M15.1 4.9 13.7 6.3M6.3 13.7 4.9 15.1M15.1 15.1 13.7 13.7M6.3 6.3 4.9 4.9"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.2"
            />
          </svg>
          <kbd className="exhibition-kbd">Alt+,</kbd>
        </button>
      </div>
    </header>
  );
}
