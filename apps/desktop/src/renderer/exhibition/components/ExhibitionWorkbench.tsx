import type { Dispatch, SyntheticEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { DemoAction } from '../engine/reducer';
import type {
  DemoLayoutPresetId,
  DemoSession,
  DemoSideModuleId,
  DemoState,
  DemoWorkspace,
} from '../engine/types';
import { ExhibitionComposer } from './ExhibitionComposer';
import { ExhibitionConversation } from './ExhibitionConversation';
import { ExhibitionModules } from './ExhibitionModules';
import { ExhibitionTerminalPanel } from './ExhibitionTerminalPanel';
import '../styles/workbench.css';

export interface ExhibitionWorkbenchProps {
  state: DemoState;
  session: DemoSession;
  workspace: DemoWorkspace;
  dispatch: Dispatch<DemoAction>;
  onOpenCommandPalette: () => void;
  onComposerFocusChange?: (focused: boolean) => void;
}

interface ModuleMeta {
  id: DemoSideModuleId;
  label: string;
}

const MODULES: ModuleMeta[] = [
  { id: 'changes', label: '改动' },
  { id: 'preview', label: '产物' },
  { id: 'deliver', label: '验收' },
  { id: 'log', label: '日志' },
  { id: 'caps', label: '能力' },
  { id: 'context', label: '上下文' },
  { id: 'term', label: '终端' },
];

interface PresetMeta {
  id: DemoLayoutPresetId;
  label: string;
  hint: string;
}

const PRESETS: PresetMeta[] = [
  { id: 'focus', label: '专注对话', hint: 'Alt+1' },
  { id: 'review', label: '代码审阅', hint: 'Alt+2' },
  { id: 'deliver', label: '验收交付', hint: 'Alt+3' },
  { id: 'console', label: '全览控制台', hint: 'Alt+4' },
];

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
      return { label: '空白会话', tone: 'neutral' };
    case 'running':
      return {
        label: progress ? `运行中 ${progress}` : '运行中',
        tone: 'running',
      };
    case 'permission':
      return { label: '等你允许', tone: 'waiting' };
    case 'denied':
      return { label: '已拒绝 · 保留讨论', tone: 'danger' };
    case 'stopping':
      return { label: '停止中', tone: 'warn' };
    case 'stopped':
      return { label: '已停止', tone: 'neutral' };
    case 'applied':
      return { label: '已应用 · 未验收', tone: 'warn' };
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

function deliverDot(session: DemoSession): string {
  const allPass =
    session.checks.length > 0 &&
    session.checks.every((check) => check.status === 'pass');
  if (session.phase === 'delivered') return 'ok';
  if (allPass) return 'ok';
  if (session.phase === 'verifying') return 'active';
  if (session.checks.length > 0) return 'warn';
  return 'idle';
}

export function ExhibitionWorkbench({
  state,
  session,
  workspace,
  dispatch,
  onOpenCommandPalette,
  onComposerFocusChange,
}: ExhibitionWorkbenchProps): React.JSX.Element {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(session.title);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number } | null>(null);
  const presetMenuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      const index = ['1', '2', '3', '4'].indexOf(event.key);
      if (index < 0) return;
      const preset = PRESETS[index];
      if (!preset) return;
      event.preventDefault();
      dispatch({ type: 'APPLY_LAYOUT_PRESET', preset: preset.id });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dispatch]);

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
  const hasSideModules = session.sideModules.length > 0;

  const commitRename = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const next = titleDraft.trim();
    if (next) {
      dispatch({ type: 'RENAME_SESSION', sessionId: session.id, title: next });
    }
    setEditingTitle(false);
  };

  const applyFromPointer = (clientX: number): void => {
    const element = bodyRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = ((clientX - rect.left) / rect.width) * 100;
    dispatch({ type: 'SET_SPLIT_RATIO', ratio });
  };

  const closePresetMenu = (): void => {
    if (presetMenuRef.current) presetMenuRef.current.open = false;
  };

  const mainStyle = hasSideModules
    ? {
        flexBasis: `${String(session.splitRatio)}%`,
        flexGrow: 0,
        flexShrink: 0,
      }
    : { flexGrow: 1, flexBasis: 'auto', flexShrink: 0 };

  return (
    <div
      className="exb-workbench"
      data-motion={state.motion === 'reduce' ? 'reduce' : 'system'}
    >
      <header className="exb-topbar">
        <div className="exb-topbar__left">
          <span className="exb-workspace-mark" aria-hidden="true">
            {initial}
          </span>
          <span className="exb-workspace-name" title={workspace.name}>
            {workspace.name}
          </span>
          {workspace.readOnly ? (
            <span className="exb-lock" role="img" aria-label="只读工作区">
              只读
            </span>
          ) : null}
          <span className="exb-branch" title={`分支 ${workspace.branch}`}>
            {workspace.branch}
          </span>
          {editingTitle ? (
            <form className="exb-title-edit" onSubmit={commitRename}>
              <input
                aria-label="会话标题"
                className="exb-title-input"
                maxLength={40}
                value={titleDraft}
                onChange={(event) => {
                  setTitleDraft(event.currentTarget.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setEditingTitle(false);
                  }
                }}
                autoFocus
              />
              <button type="submit" className="exb-mini">
                保存
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="exb-title"
              title={`${session.title} · 点击或双击重命名`}
              onClick={() => {
                setTitleDraft(session.title);
                setEditingTitle(true);
              }}
              onDoubleClick={() => {
                setTitleDraft(session.title);
                setEditingTitle(true);
              }}
            >
              {session.title}
            </button>
          )}
          <span className={`exb-pill exb-pill--${status.tone}`}>
            {status.label}
          </span>
          {origin ? (
            <button
              type="button"
              className="exb-origin"
              title={`跳回来源会话：${origin.title}`}
              onClick={() => {
                dispatch({ type: 'OPEN_SESSION', sessionId: origin.sessionId });
              }}
            >
              分支自 {origin.title}
            </button>
          ) : null}
        </div>
        <div className="exb-topbar__right">
          <div className="exb-modules-track" role="group" aria-label="模块开关">
            {MODULES.map((meta) => {
              const enabled =
                meta.id === 'term'
                  ? session.termDrawerOpen
                  : session.sideModules.includes(meta.id);
              return (
                <button
                  key={meta.id}
                  type="button"
                  className="exb-module-toggle"
                  aria-pressed={enabled}
                  onClick={() => {
                    if (meta.id === 'term') {
                      dispatch({ type: 'TOGGLE_TERM_DRAWER' });
                    } else {
                      dispatch({ type: 'TOGGLE_MODULE', module: meta.id });
                    }
                  }}
                >
                  <span>{meta.label}</span>
                  {meta.id === 'changes' && session.diffFiles.length > 0 ? (
                    <span className="exb-badge">
                      +{String(additions)}/-{String(deletions)}
                    </span>
                  ) : null}
                  {meta.id === 'deliver' ? (
                    <span
                      className={`exb-dot exb-dot--${deliverDot(session)}`}
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
          <details className="exb-menu" ref={presetMenuRef}>
            <summary>布局</summary>
            <div className="exb-menu__panel">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="exb-menu__item"
                  onClick={() => {
                    dispatch({
                      type: 'APPLY_LAYOUT_PRESET',
                      preset: preset.id,
                    });
                    closePresetMenu();
                  }}
                >
                  <span className="exb-menu__hint">{preset.hint}</span>
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                className="exb-menu__item"
                onClick={() => {
                  dispatch({ type: 'SAVE_CUSTOM_LAYOUT' });
                  closePresetMenu();
                }}
              >
                保存当前布局
              </button>
              <button
                type="button"
                className="exb-menu__item"
                disabled={!session.savedLayout}
                onClick={() => {
                  dispatch({ type: 'RESTORE_CUSTOM_LAYOUT' });
                  closePresetMenu();
                }}
              >
                恢复已存布局
              </button>
            </div>
          </details>
          <button
            type="button"
            className="exb-command"
            onClick={onOpenCommandPalette}
          >
            命令面板 <kbd>Ctrl+K</kbd>
          </button>
        </div>
      </header>
      <div className="exb-body" ref={bodyRef}>
        <div className="exb-main" style={mainStyle}>
          <ExhibitionConversation
            state={state}
            session={session}
            workspace={workspace}
            dispatch={dispatch}
          />
          <ExhibitionComposer
            key={session.id}
            state={state}
            session={session}
            workspace={workspace}
            dispatch={dispatch}
            onComposerFocusChange={onComposerFocusChange}
          />
          {session.termDrawerOpen ? (
            <ExhibitionTerminalPanel session={session} dispatch={dispatch} />
          ) : null}
        </div>
        {hasSideModules ? (
          <>
            <div
              role="separator"
              aria-label="调整会话与模块分栏宽度"
              aria-orientation="vertical"
              aria-valuemin={22}
              aria-valuemax={78}
              aria-valuenow={session.splitRatio}
              aria-valuetext={`${String(Math.round(session.splitRatio))}%`}
              tabIndex={0}
              className="exb-split"
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.focus();
                event.currentTarget.setPointerCapture(event.pointerId);
                dragRef.current = { pointerId: event.pointerId };
              }}
              onPointerMove={(event) => {
                if (!dragRef.current) return;
                applyFromPointer(event.clientX);
              }}
              onPointerUp={() => {
                dragRef.current = null;
              }}
              onPointerCancel={() => {
                dragRef.current = null;
              }}
              onLostPointerCapture={() => {
                dragRef.current = null;
              }}
              onKeyDown={(event) => {
                const step = event.shiftKey ? 6 : 2;
                let next: number | null = null;
                if (event.key === 'ArrowLeft') next = session.splitRatio - step;
                else if (event.key === 'ArrowRight')
                  next = session.splitRatio + step;
                else if (event.key === 'Home') next = 22;
                else if (event.key === 'End') next = 78;
                if (next === null) return;
                event.preventDefault();
                dispatch({ type: 'SET_SPLIT_RATIO', ratio: next });
              }}
            >
              <span aria-hidden="true" />
            </div>
            <div className="exb-modules">
              <ExhibitionModules
                session={session}
                workspace={workspace}
                dispatch={dispatch}
              />
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
