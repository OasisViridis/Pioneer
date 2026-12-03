import { useEffect, useRef } from 'react';
import type { Dispatch } from 'react';

import type { DemoAction } from '../engine/reducer';
import type { DemoSession, DemoState } from '../engine/types';
import { Icon } from './icons';
import { sessionStatusView } from './WorkflowSidebar';

export interface InboxPopoverProps {
  open: boolean;
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onClose: () => void;
}

function workspaceNameOf(state: DemoState, session: DemoSession): string {
  return (
    state.workspaces.find((workspace) => workspace.id === session.workspaceId)
      ?.name ?? '工作区'
  );
}

function formatSnoozeTime(until: number): string {
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(until));
}

function InboxPanel({
  state,
  dispatch,
  onClose,
}: Omit<InboxPopoverProps, 'open'>): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (panelRef.current?.contains(target) === true) return;
      if (target.closest('[data-inbox-trigger="true"]') !== null) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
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
    (session) =>
      (session.phase === 'running' || session.phase === 'verifying') &&
      session.needsYouReason === null,
  );

  const totalCount = needs.length + snoozed.length + running.length;

  const openSession = (sessionId: string): void => {
    dispatch({ type: 'OPEN_VIEW', view: sessionId });
    onClose();
  };

  return (
    <aside
      aria-label="收件箱"
      aria-modal="false"
      className="pi-popover pi-inbox pi-inbox-popover"
      data-sidebar-collapsed={state.sidebarCollapsed}
      ref={panelRef}
      role="dialog"
    >
      <header className="pi-popover__title">
        <span>收件箱</span>
        <small>{totalCount > 0 ? `${String(totalCount)} 项` : '已清空'}</small>
        <button
          aria-label="关闭收件箱"
          className="pi-icon-btn"
          onClick={onClose}
          style={{ marginLeft: 'auto', width: 24, height: 24 }}
          type="button"
        >
          <Icon name="close" size={13} />
        </button>
      </header>

      {totalCount === 0 ? (
        <div className="pi-inbox__empty">
          <Icon name="inbox" size={20} />
          <span>当前没有待处理或运行中的线程。</span>
        </div>
      ) : (
        <div className="pi-inbox__list">
          {needs.length > 0 ? (
            <>
              <div className="pi-inbox__group-label">
                等你处理 · {String(needs.length)}
              </div>
              {needs.map((session) => {
                const status = sessionStatusView(session);
                return (
                  <div className="pi-inbox__item" key={session.id}>
                    <span
                      aria-hidden="true"
                      className="pi-dot"
                      data-state={status.dot}
                    />
                    <div style={{ minWidth: 0 }}>
                      <button
                        className="pi-inbox__open"
                        onClick={() => {
                          openSession(session.id);
                        }}
                        type="button"
                      >
                        <span className="pi-inbox__title">{session.title}</span>
                        <span className="pi-inbox__reason">
                          {session.needsYouReason ?? '待处理'}
                        </span>
                      </button>
                      <div className="pi-inbox__foot">
                        <span className="pi-inbox__meta">
                          {workspaceNameOf(state, session)} · {status.label}
                        </span>
                        <button
                          className="pi-inbox__action"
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
                    </div>
                  </div>
                );
              })}
            </>
          ) : null}

          {snoozed.length > 0 ? (
            <>
              <div className="pi-inbox__group-label">
                稍后提醒 · {String(snoozed.length)}
              </div>
              {snoozed.map((session) => {
                const status = sessionStatusView(session);
                return (
                  <div className="pi-inbox__item" key={session.id}>
                    <span
                      aria-hidden="true"
                      className="pi-dot"
                      data-state={status.dot}
                    />
                    <div style={{ minWidth: 0 }}>
                      <button
                        className="pi-inbox__open"
                        onClick={() => {
                          openSession(session.id);
                        }}
                        type="button"
                      >
                        <span className="pi-inbox__title">{session.title}</span>
                      </button>
                      <div className="pi-inbox__foot">
                        <span className="pi-inbox__meta">
                          {workspaceNameOf(state, session)} ·{' '}
                          {session.snoozedUntil !== null
                            ? `${formatSnoozeTime(session.snoozedUntil)} 提醒`
                            : '已暂缓'}
                        </span>
                        <button
                          className="pi-inbox__action"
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
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          ) : null}

          {running.length > 0 ? (
            <>
              <div className="pi-inbox__group-label">
                后台进行 · {String(running.length)}
              </div>
              {running.map((session) => {
                const status = sessionStatusView(session);
                return (
                  <div className="pi-inbox__item" key={session.id}>
                    <span
                      aria-hidden="true"
                      className="pi-dot"
                      data-state={status.dot}
                    />
                    <div style={{ minWidth: 0 }}>
                      <button
                        className="pi-inbox__open"
                        onClick={() => {
                          openSession(session.id);
                        }}
                        type="button"
                      >
                        <span className="pi-inbox__title">{session.title}</span>
                        <span className="pi-inbox__meta">
                          {workspaceNameOf(state, session)} · 步骤{' '}
                          {String(
                            Math.min(
                              session.stepCursor + 1,
                              session.totalSteps,
                            ),
                          )}
                          /{String(session.totalSteps)}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          ) : null}
        </div>
      )}
    </aside>
  );
}

export function InboxPopover({
  open,
  state,
  dispatch,
  onClose,
}: InboxPopoverProps): React.JSX.Element | null {
  if (!open) return null;
  return <InboxPanel dispatch={dispatch} onClose={onClose} state={state} />;
}
