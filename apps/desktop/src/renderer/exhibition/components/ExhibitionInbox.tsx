import { useEffect } from 'react';
import type { Dispatch } from 'react';

import type { DemoAction } from '../engine/reducer';
import type { DemoSession, DemoState } from '../engine/types';

import '../styles/exhibition.css';

export interface ExhibitionInboxProps {
  open: boolean;
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
}

function workspaceName(state: DemoState, session: DemoSession): string {
  const workspace = state.workspaces.find(
    (candidate) => candidate.id === session.workspaceId,
  );
  return workspace?.name ?? '未知工作区';
}

function formatSnooze(until: number): string {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(until));
}

function progressOf(session: DemoSession): number {
  if (session.totalSteps <= 0) return 0;
  return Math.min(
    100,
    Math.max(0, Math.round((session.stepCursor / session.totalSteps) * 100)),
  );
}

function InboxPanel({
  state,
  dispatch,
  onClose,
}: {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
}): React.JSX.Element {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const needs = state.sessions.filter(
    (session) =>
      session.needsYouReason !== null && session.snoozedUntil === null,
  );
  const snoozed = state.sessions.filter(
    (session) => session.snoozedUntil !== null,
  );
  const running = state.sessions.filter(
    (session) => session.phase === 'running' || session.phase === 'verifying',
  );
  const isEmpty =
    needs.length === 0 && snoozed.length === 0 && running.length === 0;

  const openSession = (sessionId: string): void => {
    dispatch({ type: 'OPEN_SESSION', sessionId });
    onClose();
  };

  return (
    <div
      className="exhibition-inbox__overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <aside
        aria-label="收件箱"
        aria-modal="false"
        className="exhibition-inbox"
        role="dialog"
      >
        <header className="exhibition-inbox__header">
          <div>
            <h2>收件箱</h2>
            <p>需要你留意的会话会出现在这里。</p>
          </div>
          <button
            aria-label="关闭收件箱"
            className="exhibition-icon-button"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>

        {isEmpty ? (
          <p className="exhibition-inbox__empty">
            现在没有待处理的会话，可以安心继续手头的项目。
          </p>
        ) : null}

        {needs.length > 0 ? (
          <section className="exhibition-inbox__group">
            <h3>等你处理 · {String(needs.length)}</h3>
            {needs.map((session) => (
              <article className="exhibition-inbox__item" key={session.id}>
                <div className="exhibition-inbox__item-main">
                  <strong>{session.title}</strong>
                  <span className="exhibition-inbox__meta">
                    {workspaceName(state, session)} ·{' '}
                    {session.needsYouReason ?? '待处理'}
                  </span>
                </div>
                <div className="exhibition-inbox__actions">
                  <button
                    className="exhibition-primary-button exhibition-primary-button--small"
                    onClick={() => {
                      openSession(session.id);
                    }}
                    type="button"
                  >
                    前往
                  </button>
                  <button
                    className="exhibition-quiet-button"
                    onClick={() => {
                      dispatch({
                        type: 'SNOOZE_INBOX_ITEM',
                        sessionId: session.id,
                      });
                    }}
                    type="button"
                  >
                    1 小时后提醒
                  </button>
                </div>
              </article>
            ))}
          </section>
        ) : null}

        {snoozed.length > 0 ? (
          <section className="exhibition-inbox__group">
            <h3>稍后提醒 · {String(snoozed.length)}</h3>
            {snoozed.map((session) => (
              <article className="exhibition-inbox__item" key={session.id}>
                <div className="exhibition-inbox__item-main">
                  <strong>{session.title}</strong>
                  <span className="exhibition-inbox__meta">
                    {workspaceName(state, session)} ·{' '}
                    {session.snoozedUntil !== null
                      ? `${formatSnooze(session.snoozedUntil)} 提醒`
                      : '已暂缓'}
                  </span>
                </div>
                <div className="exhibition-inbox__actions">
                  <button
                    className="exhibition-quiet-button"
                    onClick={() => {
                      dispatch({
                        type: 'UN_SNOOZE_INBOX_ITEM',
                        sessionId: session.id,
                      });
                    }}
                    type="button"
                  >
                    立即恢复
                  </button>
                  <button
                    className="exhibition-primary-button exhibition-primary-button--small"
                    onClick={() => {
                      openSession(session.id);
                    }}
                    type="button"
                  >
                    前往
                  </button>
                </div>
              </article>
            ))}
          </section>
        ) : null}

        {running.length > 0 ? (
          <section className="exhibition-inbox__group">
            <h3>后台进行 · {String(running.length)}</h3>
            {running.map((session) => (
              <article className="exhibition-inbox__item" key={session.id}>
                <div className="exhibition-inbox__item-main">
                  <strong>{session.title}</strong>
                  <span className="exhibition-inbox__meta">
                    {workspaceName(state, session)} · 步骤{' '}
                    {String(
                      Math.min(session.stepCursor + 1, session.totalSteps),
                    )}
                    /{String(session.totalSteps)}
                  </span>
                  <span
                    aria-hidden="true"
                    className="exhibition-inbox__progress"
                  >
                    <span
                      className="exhibition-inbox__bar"
                      style={{ width: `${String(progressOf(session))}%` }}
                    />
                  </span>
                </div>
                <div className="exhibition-inbox__actions">
                  <button
                    className="exhibition-primary-button exhibition-primary-button--small"
                    onClick={() => {
                      openSession(session.id);
                    }}
                    type="button"
                  >
                    查看
                  </button>
                </div>
              </article>
            ))}
          </section>
        ) : null}
      </aside>
    </div>
  );
}

export function ExhibitionInbox({
  open,
  state,
  dispatch,
  onClose,
}: ExhibitionInboxProps): React.JSX.Element | null {
  if (!open) return null;
  return <InboxPanel dispatch={dispatch} onClose={onClose} state={state} />;
}
