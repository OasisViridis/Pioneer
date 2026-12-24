import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type Dispatch,
} from 'react';
import type {
  PanelId,
  Session,
  SessionId,
} from '../../shared/contracts/session-workspace';
import { createDockLayout, visibleDockPanels } from '../../shared/docking';
import { shouldIgnoreComposerShortcut } from '../state/composer-commands';
import { inspectorUiStore, surfaceToPanel } from '../state/inspector-ui-store';
import { resolveBranchOrigin } from '../state/session-branch-origin';
import type { SessionSaveStatus } from '../state/session-save-queue';
import type { SessionWorkspaceAction } from '../state/session-workspace-reducer';
import { failureText, type RunViewState } from '../state/run-view';
import { runViews } from '../state/run-view-instance';
import { triageStatusOf } from '../state/triage';
import { Conversation } from './Conversation';
import { DockSurface } from './DockSurface';
import { PanelMenu } from './PanelMenu';
import { SessionTitle } from './SessionTitle';
import { V22_COVER_TINT, V22Icon, workspaceMonogram } from './V22Primitives';
import { panelNames, WorkbenchPanel } from './WorkbenchPanels';
import { projectCoverKind, sessionStatusView } from './library-model';

const panels: PanelId[] = [
  'context',
  'capabilities',
  'runlog',
  'diff',
  'outputs',
];

interface HeaderRunStatus {
  tone: 'run' | 'ok' | 'warn' | 'bad' | 'neutral' | 'local';
  label: string;
  pulsing: boolean;
}

function headerRunStatus(session: Session, run: RunViewState): HeaderRunStatus {
  if (run.phase === 'authorizing') {
    return { tone: 'warn', label: '授权中', pulsing: false };
  }
  switch (run.status) {
    case 'starting':
    case 'running':
      return {
        tone: 'run',
        label: run.phase === 'stopping' ? '正在停止' : '运行中',
        pulsing: true,
      };
    case 'stopping':
      return { tone: 'run', label: '正在停止', pulsing: true };
    case 'completed':
      return { tone: 'ok', label: '已完成', pulsing: false };
    case 'failed':
      return {
        tone: 'bad',
        label: run.failureCode ? failureText(run.failureCode) : '失败',
        pulsing: false,
      };
    case 'stopped':
      return { tone: 'neutral', label: '已停止', pulsing: false };
    case 'unknown':
      return { tone: 'neutral', label: '状态未确认', pulsing: false };
    default: {
      const persisted = sessionStatusView(session);
      return {
        tone: persisted.tone,
        label: persisted.label,
        pulsing: false,
      };
    }
  }
}

export function SessionWorkbench({
  session,
  sourceSession,
  workspaceReadOnly,
  onBranch,
  dispatch,
  saveStatus,
}: {
  session: Session;
  sourceSession: Session | undefined;
  workspaceReadOnly: boolean;
  onBranch: (sourceId: SessionId, messageIndex: number) => boolean;
  dispatch: Dispatch<SessionWorkspaceAction>;
  saveStatus: SessionSaveStatus;
}): React.JSX.Element {
  const dock = session.dock;
  const origin = session.branchOrigin;
  const originView = resolveBranchOrigin(origin, sourceSession);
  const saved = session.savedDock;
  const atSaved = !!saved && JSON.stringify(saved) === JSON.stringify(dock);
  const customized =
    JSON.stringify(dock) !== JSON.stringify(createDockLayout('focus'));
  const reset = (): void => {
    dispatch({ type: 'RESET_LAYOUT', id: session.id });
  };
  const run = useSyncExternalStore(runViews.subscribe, () =>
    runViews.get(session.id),
  );
  const inspectorUi = useSyncExternalStore(inspectorUiStore.subscribe, () =>
    inspectorUiStore.get(session.id),
  );
  const openOptionalPanels = visibleDockPanels(dock).filter(
    (panel): panel is PanelId => panel !== 'conversation',
  );
  const openKey = openOptionalPanels.join(',');
  const prevOpenRef = useRef<readonly PanelId[]>(openOptionalPanels);

  useEffect(() => {
    const prev = prevOpenRef.current;
    prevOpenRef.current = openOptionalPanels;
    const added = openOptionalPanels.find((panel) => !prev.includes(panel));
    if (added) {
      inspectorUiStore.focusPanel(session.id, added);
    } else if (
      openOptionalPanels.length === 0 &&
      inspectorUi.inspector.maximized
    ) {
      inspectorUiStore.setMaximized(session.id, false);
    }
  }, [
    inspectorUi.inspector.maximized,
    openKey,
    openOptionalPanels,
    session.id,
  ]);

  const openInspectorPanel = useCallback(
    (panel: PanelId): void => {
      inspectorUiStore.focusPanel(session.id, panel);
      dispatch({ type: 'SHOW_PANEL', id: session.id, panel });
    },
    [dispatch, session.id],
  );

  const toggleInspector = useCallback((): void => {
    if (openOptionalPanels.length > 0) {
      inspectorUiStore.setCollapsed(session.id, !inspectorUi.collapsed);
      return;
    }
    inspectorUiStore.setCollapsed(session.id, false);
    dispatch({
      type: 'SHOW_PANEL',
      id: session.id,
      panel: inspectorUi.lastPanel,
    });
  }, [
    dispatch,
    inspectorUi.collapsed,
    inspectorUi.lastPanel,
    openOptionalPanels.length,
    session.id,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        shouldIgnoreComposerShortcut(event) ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.code !== 'KeyI'
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"], dialog[open]')) return;
      event.preventDefault();
      toggleInspector();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toggleInspector]);

  const inspectorOpen = openOptionalPanels.length > 0 && !inspectorUi.collapsed;
  const activeInspectorPanel =
    inspectorUi.inspector.activeSurface !== null
      ? surfaceToPanel(inspectorUi.inspector.activeSurface)
      : (openOptionalPanels[0] ?? null);
  const status = headerRunStatus(session, run);
  const triage = triageStatusOf(session);
  const tint = V22_COVER_TINT[projectCoverKind(session.project)];

  return (
    <div className="workbench">
      <header className="workbench-toolbar">
        <div className="workbench-identity">
          <span
            className="v22-ws-badge v22-thread-badge"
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
          <span className="v22-thread-ws" title={session.project.name}>
            {session.project.name}
          </span>
          <V22Icon name="chevron" size={10} className="v22-thread-chevron" />
          <SessionTitle
            title={session.title}
            onRename={(title) => {
              dispatch({ type: 'RENAME_SESSION', id: session.id, title });
            }}
          />
          {origin ? (
            originView?.kind === 'available' ? (
              <span className="session-branch-origin v22-branch-capsule">
                <button
                  type="button"
                  className="v22-branch-capsule__btn"
                  aria-label="打开来源会话"
                  title={`打开来源会话：${originView.title} · 第 ${String(originView.messageIndex + 1)} 条消息`}
                  onClick={() => {
                    dispatch({ type: 'OPEN_SESSION', id: origin.sessionId });
                  }}
                >
                  <V22Icon name="fork" size={10} />
                  <span>
                    来源：{originView.title} · 第 {originView.messageIndex + 1}{' '}
                    条消息
                  </span>
                </button>
              </span>
            ) : (
              <span className="session-branch-origin v22-branch-capsule v22-branch-capsule--unavailable">
                来源不可用
              </span>
            )
          ) : null}
          <span
            className={
              'v22-env-pill v22-thread-env' +
              (workspaceReadOnly ? ' v22-env-pill--readonly' : '')
            }
            title={workspaceReadOnly ? '只读工作区' : '本地工作区'}
          >
            <V22Icon name={workspaceReadOnly ? 'lock' : 'folder'} size={10} />
            <span>{workspaceReadOnly ? '只读工作区' : '本地工作区'}</span>
          </span>
          <span
            className="v22-thread-status"
            data-tone={status.tone}
            role="status"
            aria-live="polite"
            title={status.label}
          >
            <span
              className={
                'v22-status-dot' +
                (status.pulsing ? ' v22-status-dot--pulse' : '')
              }
              aria-hidden="true"
            />
            <span>{status.label}</span>
          </span>
        </div>

        <div className="v22-toolbar-actions">
          {triage === 'active' ? (
            <>
              <button
                type="button"
                className="v22-toolbar-btn"
                aria-label="暂缓"
                title="暂缓此会话"
                onClick={() => {
                  dispatch({
                    type: 'SET_SESSION_TRIAGE',
                    id: session.id,
                    status: 'snoozed',
                  });
                }}
              >
                <V22Icon name="alarm" size={13} />
                <span className="v22-toolbar-btn__label">暂缓</span>
              </button>
              <button
                type="button"
                className="v22-toolbar-btn"
                aria-label="收尾"
                title="收尾归档此会话"
                onClick={() => {
                  dispatch({
                    type: 'SET_SESSION_TRIAGE',
                    id: session.id,
                    status: 'settled',
                  });
                }}
              >
                <V22Icon name="archive" size={13} />
                <span className="v22-toolbar-btn__label">收尾</span>
              </button>
            </>
          ) : triage === 'snoozed' ? (
            <>
              <button
                type="button"
                className="v22-toolbar-btn"
                aria-label="唤醒"
                title="恢复为进行中"
                onClick={() => {
                  dispatch({
                    type: 'SET_SESSION_TRIAGE',
                    id: session.id,
                    status: 'active',
                  });
                }}
              >
                <V22Icon name="alarm" size={13} />
                <span className="v22-toolbar-btn__label">唤醒</span>
              </button>
              <button
                type="button"
                className="v22-toolbar-btn"
                aria-label="收尾"
                title="收尾归档此会话"
                onClick={() => {
                  dispatch({
                    type: 'SET_SESSION_TRIAGE',
                    id: session.id,
                    status: 'settled',
                  });
                }}
              >
                <V22Icon name="archive" size={13} />
                <span className="v22-toolbar-btn__label">收尾</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className="v22-toolbar-btn"
              aria-label="移回进行中"
              title="移回进行中"
              onClick={() => {
                dispatch({
                  type: 'SET_SESSION_TRIAGE',
                  id: session.id,
                  status: 'active',
                });
              }}
            >
              <V22Icon name="undo" size={13} />
              <span className="v22-toolbar-btn__label">移回进行中</span>
            </button>
          )}

          <span className="v22-toolbar-sep" aria-hidden="true" />

          <button
            type="button"
            className={
              'v22-toolbar-btn' +
              (inspectorOpen ? ' v22-toolbar-btn--active' : '')
            }
            aria-label="检查器"
            aria-pressed={inspectorOpen}
            title="展开 / 收起检查器 (Ctrl+I)"
            onClick={toggleInspector}
          >
            <V22Icon name="panel" size={13} />
            <span className="v22-toolbar-btn__label">检查器</span>
          </button>

          {dock.hidden.includes('conversation') ? (
            <button
              className="button v22-toolbar-btn"
              type="button"
              onClick={() => {
                dispatch({
                  type: 'TOGGLE_PANEL',
                  id: session.id,
                  panel: 'conversation',
                });
              }}
            >
              恢复会话面板
            </button>
          ) : null}
          <PanelMenu label="模块" summary="模块" className="module-picker">
            {panels.map((panel) => (
              <button
                type="button"
                key={panel}
                aria-pressed={!dock.hidden.includes(panel)}
                onClick={() => {
                  dispatch({ type: 'TOGGLE_PANEL', id: session.id, panel });
                }}
              >
                {dock.hidden.includes(panel) ? '+ ' : '✓ '}
                {panelNames[panel]}
              </button>
            ))}
          </PanelMenu>
          <PanelMenu label="布局操作" summary="布局">
            <button type="button" onClick={reset}>
              恢复默认布局
            </button>
            <button
              type="button"
              disabled={!saved}
              onClick={() => {
                dispatch({ type: 'RESTORE_SAVED_LAYOUT', id: session.id });
              }}
            >
              恢复已存布局
            </button>
          </PanelMenu>
        </div>
      </header>
      <div
        className={
          'layout-notice ' +
          (atSaved && saveStatus.status === 'saved'
            ? 'layout-notice--saved'
            : '')
        }
        hidden={!customized && !saved}
      >
        <span>
          {atSaved
            ? saveStatus.status === 'saved'
              ? '布局已保存'
              : saveStatus.status === 'error'
                ? '布局保存失败，请重试'
                : '正在保存布局…'
            : '布局已修改'}
        </span>
        <button
          type="button"
          className="button button--primary"
          disabled={atSaved}
          onClick={() => {
            dispatch({ type: 'SAVE_LAYOUT', id: session.id });
          }}
        >
          {atSaved ? '已保存' : '保存布局'}
        </button>
        <button type="button" className="button" onClick={reset}>
          恢复默认布局
        </button>
      </div>
      <DockSurface
        session={session}
        dispatch={dispatch}
        inspectorCollapsed={inspectorUi.collapsed}
        inspectorMaximized={inspectorUi.inspector.maximized}
        activeInspectorPanel={activeInspectorPanel}
        onSelectInspectorPanel={(panel) => {
          inspectorUiStore.focusPanel(session.id, panel);
        }}
        onToggleInspectorMaximize={() => {
          inspectorUiStore.toggleMaximize(session.id);
        }}
        onCollapseInspector={() => {
          inspectorUiStore.setCollapsed(session.id, true);
        }}
        renderPanel={(panel) =>
          panel === 'conversation' ? (
            <Conversation
              session={session}
              dispatch={dispatch}
              workspaceReadOnly={workspaceReadOnly}
              onBranch={onBranch}
              onOpenInspectorPanel={openInspectorPanel}
              allowDecoration={saveStatus.status !== 'error'}
            />
          ) : (
            <WorkbenchPanel
              session={session}
              dispatch={dispatch}
              panel={panel}
            />
          )
        }
      />
    </div>
  );
}
