import type { Dispatch, SyntheticEvent } from 'react';
import { useRef, useState } from 'react';

import type { DemoAction } from '../engine/reducer';
import type {
  DemoEnvironment,
  DemoSession,
  DemoState,
  DemoWorkspace,
} from '../engine/types';
import { WsIcon } from './ApprovalCard';
import { ConversationStream } from './ConversationStream';
import { FloatingComposer } from './FloatingComposer';
import { InspectorDrawer } from './InspectorDrawer';
import { TerminalDrawer } from './TerminalDrawer';
import '../styles/workspace.css';

export interface ThreadWorkspaceProps {
  state: DemoState;
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
  onOpenInNewWindow?: (target?: {
    view?: 'home' | 'thread';
    sessionId?: string;
  }) => void;
  onComposerFocusChange?: (focused: boolean) => void;
}

interface PhaseStatus {
  label: string;
  tone: 'neutral' | 'running' | 'waiting' | 'warn' | 'ok' | 'danger';
}

const ENVIRONMENTS: { id: DemoEnvironment; label: string }[] = [
  { id: 'local', label: '本地沙箱' },
  { id: 'worktree', label: '独立工作树' },
];

function phaseStatus(session: DemoSession): PhaseStatus {
  const progress =
    session.totalSteps > 0
      ? `${String(Math.min(session.stepCursor, session.totalSteps))}/${String(session.totalSteps)}`
      : '';
  switch (session.phase) {
    case 'empty':
      return { label: '空白线程', tone: 'neutral' };
    case 'running':
      return {
        label: progress ? `运行中 ${progress}` : '运行中',
        tone: 'running',
      };
    case 'permission':
      return { label: '待授权', tone: 'waiting' };
    case 'denied':
      return { label: '已拒绝', tone: 'danger' };
    case 'stopping':
      return { label: '停止中', tone: 'warn' };
    case 'stopped':
      return { label: '已停止', tone: 'neutral' };
    case 'applied':
      return { label: '待验收', tone: 'warn' };
    case 'verifying':
      return {
        label: progress ? `验收中 ${progress}` : '验收中',
        tone: 'running',
      };
    case 'verified':
      return { label: '验收通过', tone: 'ok' };
    case 'delivered':
      return {
        label: `已交付 v${String(session.deliveredVersion)}`,
        tone: 'ok',
      };
    default:
      return { label: '进行中', tone: 'neutral' };
  }
}

export function ThreadWorkspace({
  state,
  session,
  workspace,
  dispatch,
  onOpenInNewWindow,
  onComposerFocusChange,
}: ThreadWorkspaceProps): React.JSX.Element {
  const [prevSessionId, setPrevSessionId] = useState(session.id);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(session.title);
  if (prevSessionId !== session.id) {
    setPrevSessionId(session.id);
    setEditingTitle(false);
    setTitleDraft(session.title);
  }
  const [draggingInspector, setDraggingInspector] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<number | null>(null);

  const status = phaseStatus(session);
  const initial = session.projectCode || workspace.name.slice(0, 1);
  const origin = session.branchOrigin;

  const additions = session.diffFiles.reduce(
    (total, file) => total + file.additions,
    0,
  );
  const deletions = session.diffFiles.reduce(
    (total, file) => total + file.deletions,
    0,
  );

  const commitTitle = (): void => {
    const next = titleDraft.trim();
    if (next && next !== session.title) {
      dispatch({ type: 'RENAME_SESSION', sessionId: session.id, title: next });
    }
    setEditingTitle(false);
  };

  const handleRenameSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    commitTitle();
  };

  const applyInspectorFromPointer = (clientX: number): void => {
    const body = bodyRef.current;
    if (!body) return;
    const rect = body.getBoundingClientRect();
    if (rect.width <= 0) return;
    const widthPx = rect.right - clientX;
    dispatch({
      type: 'SET_RIGHT_PANEL_WIDTH',
      width: widthPx,
      sessionId: session.id,
    });
  };

  const isDiffActive =
    session.rightPanelOpen && session.activeRightPanelTab === 'diff';

  return (
    <div
      className="tw-root"
      data-motion={state.motion === 'reduce' ? 'reduce' : 'system'}
    >
      <header className="tw-header">
        <div className="tw-header__lead">
          <span className="tw-mark" aria-hidden="true">
            {initial}
          </span>
          <span className="tw-crumb" title={workspace.name}>
            {workspace.name}
          </span>
          <span className="tw-crumb-sep" aria-hidden="true">
            /
          </span>

          {editingTitle ? (
            <form onSubmit={handleRenameSubmit}>
              <input
                aria-label="线程标题"
                className="tw-title-input"
                maxLength={48}
                value={titleDraft}
                autoFocus
                onChange={(event) => {
                  setTitleDraft(event.currentTarget.value);
                }}
                onBlur={commitTitle}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setTitleDraft(session.title);
                    setEditingTitle(false);
                  }
                }}
              />
            </form>
          ) : (
            <button
              type="button"
              className="tw-title"
              title={`${session.title} · 双击重命名`}
              onDoubleClick={() => {
                setTitleDraft(session.title);
                setEditingTitle(true);
              }}
            >
              {session.title}
            </button>
          )}

          <span
            className="tw-meta tw-meta--branch"
            title={`分支 ${workspace.branch}`}
          >
            <WsIcon name="branch" />
            {workspace.branch}
          </span>

          <label
            className="tw-env-select"
            title={
              workspace.readOnly
                ? '只读工作区固定使用本地沙箱'
                : '切换当前线程执行环境'
            }
          >
            <WsIcon
              name={session.environment === 'worktree' ? 'worktree' : 'laptop'}
            />
            <select
              aria-label="顶栏执行环境"
              value={session.environment}
              onChange={(event) => {
                const next = ENVIRONMENTS.find(
                  (env) => env.id === event.currentTarget.value,
                );
                if (next) {
                  dispatch({
                    type: 'SET_ENVIRONMENT',
                    environment: next.id,
                    sessionId: session.id,
                  });
                }
              }}
            >
              {ENVIRONMENTS.map((env) => (
                <option
                  key={env.id}
                  value={env.id}
                  disabled={workspace.readOnly && env.id !== 'local'}
                >
                  {env.label}
                </option>
              ))}
            </select>
          </label>

          {workspace.readOnly ? (
            <span className="tw-meta tw-meta--lock" title="只读工作区">
              <WsIcon name="lock" />
              只读
            </span>
          ) : null}

          {origin ? (
            <button
              type="button"
              className="tw-origin"
              title={`跳回父线程：${origin.title}`}
              onClick={() => {
                dispatch({
                  type: 'OPEN_THREAD',
                  sessionId: origin.sessionId,
                });
              }}
            >
              分叉自 {origin.title}
            </button>
          ) : null}

          <span className="tw-status" title={status.label}>
            <span
              className={`tw-dot tw-dot--${status.tone}`}
              aria-hidden="true"
            />
            <span>{status.label}</span>
          </span>
        </div>

        <div className="tw-header__actions">
          {session.triageState === 'active' ? (
            <>
              <button
                type="button"
                className="tw-hbtn"
                aria-label="暂缓线程"
                title="暂缓线程 (1 小时后提醒)"
                onClick={() => {
                  dispatch({
                    type: 'SNOOZE_SESSION',
                    sessionId: session.id,
                    snoozeLabel: '1 小时后',
                  });
                }}
              >
                <WsIcon name="clock" />
                <span className="tw-hbtn__label">暂缓</span>
              </button>
              <button
                type="button"
                className="tw-hbtn"
                aria-label="收尾线程"
                title="标记该线程已收尾"
                onClick={() => {
                  dispatch({
                    type: 'SETTLE_SESSION',
                    sessionId: session.id,
                  });
                }}
              >
                <WsIcon name="archive" />
                <span className="tw-hbtn__label">收尾</span>
              </button>
            </>
          ) : session.triageState === 'snoozed' ? (
            <button
              type="button"
              className="tw-hbtn"
              aria-label="恢复活跃"
              title={`已暂缓 (${session.snoozeLabel ?? '1 小时后'}) · 点击唤醒`}
              onClick={() => {
                dispatch({
                  type: 'UNSNOOZE_SESSION',
                  sessionId: session.id,
                });
              }}
            >
              <WsIcon name="clock" />
              <span className="tw-hbtn__label">唤醒</span>
            </button>
          ) : (
            <button
              type="button"
              className="tw-hbtn"
              aria-label="重新打开线程"
              title="重新打开此已收尾线程"
              onClick={() => {
                dispatch({
                  type: 'UNSETTLE_SESSION',
                  sessionId: session.id,
                });
              }}
            >
              <WsIcon name="archive" />
              <span className="tw-hbtn__label">重开</span>
            </button>
          )}

          <span className="tw-hsep" aria-hidden="true" />

          <button
            type="button"
            className="tw-hbtn"
            aria-pressed={isDiffActive}
            aria-label="改动"
            title="开关改动 Diff 面板"
            onClick={() => {
              dispatch({
                type: 'TOGGLE_RIGHT_PANEL',
                surface: 'diff',
                sessionId: session.id,
              });
            }}
          >
            <WsIcon name="diff" />
            {session.diffFiles.length > 0 ? (
              <span className="tw-hbtn__stat">
                <span className="tw-add">+{String(additions)}</span>{' '}
                <span className="tw-del">-{String(deletions)}</span>
              </span>
            ) : (
              <span className="tw-hbtn__label">改动</span>
            )}
          </button>

          <button
            type="button"
            className="tw-hbtn"
            aria-pressed={session.termOpen}
            aria-label="终端"
            title="受限终端 (Ctrl+J)"
            onClick={() => {
              dispatch({ type: 'TOGGLE_TERMINAL', sessionId: session.id });
            }}
          >
            <WsIcon name="terminal" />
            <span className="tw-hbtn__label">终端</span>
          </button>

          <button
            type="button"
            className="tw-hbtn"
            aria-pressed={session.rightPanelOpen}
            aria-label="检查器"
            title="开关右侧检查器 (Ctrl+I)"
            onClick={() => {
              dispatch({ type: 'TOGGLE_RIGHT_PANEL', sessionId: session.id });
            }}
          >
            <WsIcon name="inspector" />
            <span className="tw-hbtn__label">检查器</span>
          </button>

          <button
            type="button"
            className="tw-hbtn"
            data-testid="open-in-new-window"
            aria-label="新窗口打开"
            title="在独立窗口打开此线程"
            onClick={() => {
              onOpenInNewWindow?.({
                view: 'thread',
                sessionId: session.id,
              });
            }}
          >
            <WsIcon name="newWindow" />
            <span className="tw-hbtn__label">新窗口</span>
          </button>
        </div>
      </header>

      <div
        className={
          session.rightPanelOpen && session.rightPanelMaximized
            ? 'tw-body is-right-max'
            : 'tw-body'
        }
        ref={bodyRef}
      >
        <div className="tw-main">
          <div className="tw-stage">
            <ConversationStream
              session={session}
              workspace={workspace}
              dispatch={dispatch}
            />
            <FloatingComposer
              key={session.id}
              state={state}
              session={session}
              workspace={workspace}
              dispatch={dispatch}
              onComposerFocusChange={onComposerFocusChange}
            />
          </div>
          {session.termOpen ? (
            <TerminalDrawer session={session} dispatch={dispatch} />
          ) : null}
        </div>

        {session.rightPanelOpen ? (
          <>
            <div
              role="separator"
              aria-label="调整检查器宽度"
              aria-orientation="vertical"
              aria-valuemin={340}
              aria-valuemax={680}
              aria-valuenow={session.rightPanelWidth}
              aria-valuetext={`${String(Math.round(session.rightPanelWidth))} 像素`}
              tabIndex={0}
              className={
                draggingInspector
                  ? 'tw-inspector-split is-dragging'
                  : 'tw-inspector-split'
              }
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.focus();
                event.currentTarget.setPointerCapture(event.pointerId);
                dragRef.current = event.pointerId;
                setDraggingInspector(true);
              }}
              onPointerMove={(event) => {
                if (dragRef.current === null) return;
                applyInspectorFromPointer(event.clientX);
              }}
              onPointerUp={() => {
                dragRef.current = null;
                setDraggingInspector(false);
              }}
              onPointerCancel={() => {
                dragRef.current = null;
                setDraggingInspector(false);
              }}
              onLostPointerCapture={() => {
                dragRef.current = null;
                setDraggingInspector(false);
              }}
              onKeyDown={(event) => {
                const step = event.shiftKey ? 40 : 16;
                let next: number | null = null;
                if (event.key === 'ArrowLeft')
                  next = session.rightPanelWidth + step;
                else if (event.key === 'ArrowRight')
                  next = session.rightPanelWidth - step;
                else if (event.key === 'Home') next = 680;
                else if (event.key === 'End') next = 340;
                if (next === null) return;
                event.preventDefault();
                dispatch({
                  type: 'SET_RIGHT_PANEL_WIDTH',
                  width: next,
                  sessionId: session.id,
                });
              }}
            />
            <InspectorDrawer
              session={session}
              workspace={workspace}
              dispatch={dispatch}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}
