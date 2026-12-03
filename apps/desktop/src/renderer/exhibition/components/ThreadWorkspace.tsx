import type { Dispatch, SyntheticEvent } from 'react';
import { useRef, useState } from 'react';

import type { DemoAction } from '../engine/reducer';
import type {
  DemoPaneId,
  DemoSession,
  DemoState,
  DemoViewTarget,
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
  paneId?: DemoPaneId;
  isActivePane?: boolean;
  paneCount?: number;
  dispatch: Dispatch<DemoAction>;
  onComposerFocusChange?: (focused: boolean) => void;
}

interface PhaseStatus {
  label: string;
  tone: 'neutral' | 'running' | 'waiting' | 'warn' | 'ok' | 'danger';
}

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

function pickSplitTarget(
  state: DemoState,
  currentSessionId: string,
): DemoViewTarget {
  const fromOpen = state.openPageIds.find(
    (id) =>
      id !== currentSessionId &&
      state.sessions.some((candidate) => candidate.id === id),
  );
  if (fromOpen) return fromOpen;
  const fromAll = state.sessions.find(
    (candidate) => candidate.id !== currentSessionId,
  );
  return fromAll ? fromAll.id : 'library';
}

export function ThreadWorkspace({
  state,
  session,
  workspace,
  paneId,
  isActivePane,
  paneCount,
  dispatch,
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

  const resolvedPaneCount = paneCount ?? state.panes.length;
  const resolvedIsActive =
    isActivePane ?? (paneId ? state.activePaneId === paneId : true);
  const isSplit = resolvedPaneCount > 1;
  const status = phaseStatus(session);
  const initial = workspace.name.slice(0, 1);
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
    const widthPct = ((rect.right - clientX) / rect.width) * 100;
    dispatch({
      type: 'SET_INSPECTOR_WIDTH',
      width: widthPct,
      sessionId: session.id,
    });
  };

  const handleSplitClick = (): void => {
    if (isSplit) {
      const other = state.panes.find((pane) => pane.id !== paneId);
      dispatch({ type: 'CLOSE_PANE', paneId: other?.id });
      return;
    }
    const target = pickSplitTarget(state, session.id);
    dispatch({ type: 'OPEN_IN_SPLIT', view: target });
  };

  const focusThisPane = (): void => {
    if (isSplit && paneId && state.activePaneId !== paneId) {
      dispatch({ type: 'FOCUS_PANE', paneId });
    }
  };

  return (
    <div
      className={
        isSplit && resolvedIsActive ? 'tw-root is-pane-active' : 'tw-root'
      }
      data-motion={state.motion === 'reduce' ? 'reduce' : 'system'}
      onMouseDownCapture={focusThisPane}
      onFocusCapture={focusThisPane}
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

          <span
            className="tw-meta"
            title={
              session.environment === 'worktree' ? '独立工作树环境' : '本地环境'
            }
          >
            <WsIcon
              name={session.environment === 'worktree' ? 'worktree' : 'laptop'}
            />
            {session.environment === 'worktree' ? '独立工作树' : '本地'}
          </span>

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
                  type: 'OPEN_VIEW',
                  view: origin.sessionId,
                  paneId,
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
          <button
            type="button"
            className="tw-hbtn"
            aria-pressed={isSplit}
            aria-label={isSplit ? '退出分屏' : '分屏'}
            title={isSplit ? '退出双栏分屏' : '在分屏打开对比线程'}
            onClick={handleSplitClick}
          >
            <WsIcon name="split" />
            <span className="tw-hbtn__label">分屏</span>
          </button>

          <button
            type="button"
            className="tw-hbtn"
            aria-pressed={
              session.inspectorOpen && session.inspectorTab === 'changes'
            }
            aria-label="改动"
            title="查看改动 Diff"
            onClick={() => {
              dispatch({
                type: 'TOGGLE_INSPECTOR',
                tab: 'changes',
                sessionId: session.id,
              });
            }}
          >
            <WsIcon name="diff" />
            <span className="tw-hbtn__label">改动</span>
            {session.diffFiles.length > 0 ? (
              <span className="tw-hbtn__stat">
                <span className="tw-add">+{String(additions)}</span>{' '}
                <span className="tw-del">-{String(deletions)}</span>
              </span>
            ) : null}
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
            aria-pressed={session.inspectorOpen}
            aria-label="检查器"
            title="切换右侧检查器"
            onClick={() => {
              dispatch({ type: 'TOGGLE_INSPECTOR', sessionId: session.id });
            }}
          >
            <WsIcon name="inspector" />
            <span className="tw-hbtn__label">检查器</span>
          </button>

          {isSplit ? (
            <>
              <span className="tw-hsep" aria-hidden="true" />
              <button
                type="button"
                className="tw-hbtn tw-hbtn--close"
                aria-label="关闭当前窗格"
                title="关闭当前窗格"
                onClick={() => {
                  dispatch({ type: 'CLOSE_PANE', paneId });
                }}
              >
                <WsIcon name="close" />
              </button>
            </>
          ) : null}
        </div>
      </header>

      <div className="tw-body" ref={bodyRef}>
        <div className="tw-main">
          <div className="tw-stage">
            <ConversationStream
              session={session}
              workspace={workspace}
              isActivePane={resolvedIsActive}
              dispatch={dispatch}
            />
            <FloatingComposer
              key={session.id}
              state={state}
              session={session}
              workspace={workspace}
              paneId={paneId}
              dispatch={dispatch}
              onComposerFocusChange={onComposerFocusChange}
            />
          </div>
          {session.termOpen ? (
            <TerminalDrawer session={session} dispatch={dispatch} />
          ) : null}
        </div>

        {session.inspectorOpen ? (
          <>
            <div
              role="separator"
              aria-label="调整检查器宽度"
              aria-orientation="vertical"
              aria-valuemin={28}
              aria-valuemax={58}
              aria-valuenow={session.inspectorWidth}
              aria-valuetext={`${String(Math.round(session.inspectorWidth))}%`}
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
                const step = event.shiftKey ? 6 : 2;
                let next: number | null = null;
                if (event.key === 'ArrowLeft')
                  next = session.inspectorWidth + step;
                else if (event.key === 'ArrowRight')
                  next = session.inspectorWidth - step;
                else if (event.key === 'Home') next = 58;
                else if (event.key === 'End') next = 28;
                if (next === null) return;
                event.preventDefault();
                dispatch({
                  type: 'SET_INSPECTOR_WIDTH',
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
